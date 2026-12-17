from unittest.mock import AsyncMock, patch
from fastapi.testclient import TestClient

from app.main import app
from app.schemas.analysis import AskStockResponse
from app.services import analysis, global_macro, symbols, voice_intent

client = TestClient(app)


def test_kpit_and_conversational_hindi_intents() -> None:
    p1 = voice_intent.rule_parse_intent("अरे यार मुझे KPI टेक के बारे में बताओ")
    assert p1.intent == "analyze_stock"
    assert p1.symbol_text is not None
    matches, _ = symbols.search_symbols(p1.symbol_text, limit=3)
    assert matches and matches[0][0].symbol == "KPITTECH.NS"

    p2 = voice_intent.rule_parse_intent("क्या टाटा मोटर्स में कोई नई डील या गठबंधन हुई है?")
    assert p2.intent == "analyze_stock"
    assert p2.is_question is True
    assert p2.symbol_text is not None
    m2, _ = symbols.search_symbols(p2.symbol_text, limit=3)
    assert m2 and m2[0][0].symbol == "TMPV.NS"

    p3 = voice_intent.rule_parse_intent("क्या इस पर कोई न्यूज़ है? क्या ये बढ़ने वाला है?")
    assert p3.intent == "ask_followup"
    assert p3.is_question is True

    p4 = voice_intent.rule_parse_intent("international market kaisa hai")
    assert p4.intent == "global_market"


def test_voice_followup_uses_active_symbol_and_news() -> None:
    mock_qa = AskStockResponse(
        symbol="ITC.NS",
        question="kya is par koi news hai",
        answer="ITC की ताज़ा खबर सकारात्मक है और स्कोर 65/100 (Bullish संकेत) दिखाता है। यह केवल एजुकेशनल एनालिसिस है।",
        provider_used="rules",
        as_of="2026-12-18T05:00:00+05:30",
    )
    with patch.object(analysis, "answer_stock_question", new=AsyncMock(return_value=mock_qa)):
        resp = client.post(
            "/api/v1/voice/command",
            data={
                "transcript_hint": "क्या इस पर कोई न्यूज़ है? क्या ये बढ़ने वाला है?",
                "active_symbol": "ITC.NS",
                "language_hint": "hi-IN",
            },
        )
    assert resp.status_code == 200
    body = resp.json()
    assert body["intent"] == "ask_followup"
    assert body["symbol"] == "ITC.NS"
    assert "ITC" in body["spoken_summary"]


def test_voice_global_market_and_news_in_qa() -> None:
    mock_macro = {
        "as_of": "2026-12-18T05:00:00+05:30",
        "cues": [{"symbol": "^IXIC", "name": "NASDAQ", "price": 19500.0, "change_pct": 1.15}],
        "global_headlines": ["US tech rallies on AI spending"],
        "india_headlines": ["Nifty eyes steady start"],
        "summary": "NASDAQ 19500.0 (+1.15%)",
    }
    with patch.object(global_macro, "get_global_macro_snapshot", new=AsyncMock(return_value=mock_macro)):
        resp = client.post(
            "/api/v1/voice/command",
            data={"transcript_hint": "global market news kya hai", "language_hint": "hi-IN"},
        )
    assert resp.status_code == 200
    body = resp.json()
    assert body["intent"] == "global_market"
    assert "NASDAQ" in body["spoken_summary"]
