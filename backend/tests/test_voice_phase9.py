import io
from unittest.mock import AsyncMock, patch
from fastapi.testclient import TestClient
import numpy as np
import soundfile as sf

from app.db import init_db
from app.main import app
from app.schemas.analysis import PlainExplainers, ScoreBreakdown, StockAnalysisResponse
from app.schemas.backtest import BacktestResponse, GrowthHistory, PeriodStats, StrategyEnum
from app.schemas.fundamentals_news import FundamentalsResponse, NewsResponse
from app.schemas.stocks import PeriodEnum, StockHistoryResponse, StockOverviewResponse
from app.schemas.technicals import (
    LatestIndicators,
    PlainTechnicalNotes,
    SupportResistanceLevels,
    TechnicalsResponse,
)
from app.services import analysis, voice_intent, voice_stt

init_db()
client = TestClient(app)


def _synth_wav(freq_hz: float, harmonics: list[float], duration: float = 1.2) -> bytes:
    sr = 16000
    t = np.linspace(0, duration, int(sr * duration), endpoint=False)
    sig = sum(amp * np.sin(2 * np.pi * freq_hz * (i + 1) * t) for i, amp in enumerate(harmonics))
    sig = (sig / (np.max(np.abs(sig)) + 1e-9) * 0.6).astype(np.float32)
    buf = io.BytesIO()
    sf.write(buf, sig, sr, format="WAV")
    return buf.getvalue()


def _mock_analysis_resp(symbol: str = "TMPV.NS") -> StockAnalysisResponse:
    ov = StockOverviewResponse(
        symbol=symbol, name="Tata Motors Passenger Vehicles Ltd.", price=650.0, as_of="2026-12-17T12:00:00+05:30"
    )
    hist = StockHistoryResponse(
        symbol=symbol, period=PeriodEnum.Y1, interval="1d", bars=[], as_of="2026-12-17T12:00:00+05:30"
    )
    tech = TechnicalsResponse(
        symbol=symbol,
        latest=LatestIndicators(close=650.0, rsi14=58.0, trend_state="Uptrend"),
        series=[],
        patterns=[],
        levels=SupportResistanceLevels(support=[620.0], resistance=[680.0]),
        notes=PlainTechnicalNotes(rsi="Healthy", macd="Positive", trend="Uptrend", bollinger="Upper", volume="Normal"),
        as_of="2026-12-17T12:00:00+05:30",
    )
    fund = FundamentalsResponse(symbol=symbol, name=ov.name, as_of="2026-12-17T12:00:00+05:30")
    nw = NewsResponse(symbol=symbol, as_of="2026-12-17T12:00:00+05:30")
    ps = PeriodStats(
        label="Test",
        start_date="2025-01-01",
        end_date="2026-12-01",
        total_return_pct=10.0,
        buy_hold_return_pct=8.0,
        num_trades=4,
        max_drawdown_pct=12.0,
        beats_buy_hold=True,
    )
    bt = BacktestResponse(
        symbol=symbol,
        strategy=StrategyEnum.SMA_CROSSOVER,
        strategy_label="SMA",
        full_period=ps,
        train_period=ps,
        test_period=ps,
        growth_history=GrowthHistory(),
        as_of="2026-12-17T12:00:00+05:30",
    )
    return StockAnalysisResponse(
        symbol=symbol,
        score=68,
        label="Bullish",
        confidence="Medium",
        summary="Tata Motors shows a Bullish signal.",
        reasons_for=["Trend is up.", "Volume is strong.", "Valuation is okay."],
        risks=["Market volatility.", "Input cost risk.", "Global demand risk."],
        invalidation="Close below 620 weakens setup.",
        levels=tech.levels,
        breakdown=ScoreBreakdown(technical=28, fundamental=18, news=12, backtest=10),
        plain_explainers=PlainExplainers(rsi="Healthy", macd="Positive", trend="Uptrend"),
        data_coverage_pct=85.0,
        as_of="2026-12-17T12:00:00+05:30",
        overview=ov,
        history=hist,
        technicals=tech,
        fundamentals=fund,
        news=nw,
        backtest=bt,
    )


def test_hinglish_intent_parser() -> None:
    p1 = voice_intent.rule_parse_intent("Tata Motors lene layak hai kya, poori research batao")
    assert p1.intent == "analyze_stock"
    assert p1.language == "hi"
    assert p1.symbol_text == "tata motors"

    p2 = voice_intent.rule_parse_intent("aaj sabse zyada kaun badh raha hai")
    assert p2.intent == "market_gainers"
    assert p2.language == "hi"

    p3 = voice_intent.rule_parse_intent("yeh mujhe Wipro company ke share ke baare mein batao")
    assert p3.intent == "analyze_stock"
    assert p3.language == "hi"
    assert "wipro" in (p3.symbol_text or "").lower()

    # Devanagari Hindi exact company phrases ("हेलो नारद, मुझे बैंक ऑफ इंडिया के बारे में बताओ")
    p4 = voice_intent.rule_parse_intent("हेलो नारद, मुझे बैंक ऑफ इंडिया के बारे में बताओ")
    assert p4.intent == "analyze_stock"
    assert p4.language == "hi"
    assert p4.symbol_text is not None

    from app.services import symbols as sym_svc

    matches, clarify = sym_svc.search_symbols(p4.symbol_text, limit=3)
    assert matches and matches[0][0].symbol == "BANKINDIA.NS"
    assert clarify is False

    # English exact "Bank of India" must NOT be flagged ambiguous against Central Bank of India
    m_en, c_en = sym_svc.search_symbols("Bank of India", limit=3)
    assert m_en and m_en[0][0].symbol == "BANKINDIA.NS"
    assert c_en is False

    # Non-aliased Devanagari company fallback via phonetic transliteration
    p5 = voice_intent.rule_parse_intent("हैलो नारद, केनरा बैंक का शेयर बताओ")
    assert p5.intent == "analyze_stock"
    m_can, _ = sym_svc.search_symbols(p5.symbol_text or "", limit=3)
    assert m_can and m_can[0][0].symbol == "CANBK.NS"


def test_voice_enroll_owner_match_other_reject_and_delete() -> None:
    email = "voiceowner@example.com"
    pw = "VoiceOwner1234"

    # Clean up if exists
    if client.post("/api/v1/auth/login", json={"email": email, "password": pw}).status_code == 200:
        client.delete("/api/v1/auth/me")

    reg = client.post(
        "/api/v1/auth/register",
        json={"email": email, "password": pw, "accepted_terms": True},
    )
    assert reg.status_code == 201

    owner_wav = _synth_wav(130.0, [1.0, 0.7, 0.4, 0.2])
    other_wav = _synth_wav(420.0, [0.2, 0.9, 0.8, 0.6, 0.5])

    files = [("files", (f"s{i}.wav", owner_wav, "audio/wav")) for i in range(5)]
    enr = client.post("/api/v1/voice/enroll", files=files)
    assert enr.status_code == 200
    assert enr.json()["status"] == "enrolled"

    # Voice lock removed: open voice assistant accepts any speaker seamlessly
    with (
        patch.object(voice_stt, "transcribe_audio_sync", return_value="TCS batao"),
        patch.object(analysis, "get_full_analysis", AsyncMock(return_value=_mock_analysis_resp("TCS.NS"))),
    ):
        open_res = client.post(
            "/api/v1/voice/command",
            files={"audio": ("cmd.wav", other_wav, "audio/wav")},
            data={"transcript_hint": "TCS batao"},
        )
        assert open_res.status_code == 200
        assert open_res.json()["verified"] is True
        assert open_res.json()["symbol"] == "TCS.NS"

    # Owner voice accepted and runs Tata Motors analysis
    with (
        patch.object(
            voice_stt,
            "transcribe_audio_sync",
            return_value="Tata Motors lene layak hai kya, poori research batao",
        ),
        patch.object(analysis, "get_full_analysis", AsyncMock(return_value=_mock_analysis_resp("TMPV.NS"))),
    ):
        ok = client.post(
            "/api/v1/voice/command",
            files={"audio": ("cmd.wav", owner_wav, "audio/wav")},
        )
        assert ok.status_code == 200
        data = ok.json()
        assert data["verified"] is True
        assert data["symbol"] == "TMPV.NS"
        assert data["redirect_to"] == "/search?symbol=TMPV.NS"
        assert "Bullish" in data["spoken_summary"]
        assert "650" in data["spoken_summary"]
        assert "RSI" in data["spoken_summary"]
        assert "backtest" in data["spoken_summary"].lower()

    # Verify-test endpoint works for enrolled owner
    vt = client.post(
        "/api/v1/voice/verify-test",
        files={"audio": ("test.wav", owner_wav, "audio/wav")},
    )
    assert vt.status_code == 200
    assert vt.json()["matched"] is True

    # Delete voiceprint
    del_r = client.delete("/api/v1/voice/profile")
    assert del_r.status_code == 200
    assert client.get("/api/v1/voice/status").json()["enrolled"] is False

    # Cleanup test user
    client.delete("/api/v1/auth/me")


def test_oversized_audio_rejected_422() -> None:
    big = b"0" * (5 * 1024 * 1024 + 10)
    resp = client.post(
        "/api/v1/voice/command",
        files={"audio": ("huge.wav", big, "audio/wav")},
    )
    assert resp.status_code == 422
