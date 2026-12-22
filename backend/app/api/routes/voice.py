from __future__ import annotations

import asyncio
from typing import Any
from fastapi import APIRouter, Cookie, Depends, File, Form, HTTPException, Request, UploadFile, status
import numpy as np
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.rate_limit import limiter
from app.core.security import COOKIE_NAME, decode_access_token, get_current_user
from app.db import get_db
from app.models.user import User
from app.models.voiceprint import Voiceprint
from app.schemas.stocks import PeriodEnum
from app.schemas.voice import VoiceCandidate, VoiceCommandResponse, VoiceEnrollResponse
from app.services import analysis, global_macro, scanner, symbols, voice_intent, voice_speaker, voice_stt
from app.terminal.core.origin import verify_cookie_origin

router = APIRouter(prefix="/voice", tags=["voice"])

MAX_AUDIO_BYTES = 5 * 1024 * 1024  # 5 MB per rules.md #20
ALLOWED_AUDIO_TYPES = {
    "audio/wav",
    "audio/wave",
    "audio/x-wav",
    "audio/webm",
    "audio/ogg",
    "audio/mpeg",
    "audio/mp4",
    "video/webm",
    "application/octet-stream",
}


async def _read_validated_audio(file: UploadFile) -> bytes:
    ct = (file.content_type or "application/octet-stream").split(";")[0].strip().lower()
    if ct not in ALLOWED_AUDIO_TYPES:
        raise HTTPException(status_code=422, detail="Unsupported audio format.")
    data = await file.read(MAX_AUDIO_BYTES + 1)
    if len(data) == 0:
        raise HTTPException(status_code=422, detail="Empty audio recording.")
    if len(data) > MAX_AUDIO_BYTES:
        raise HTTPException(status_code=422, detail="Audio file exceeds 5 MB limit.")
    return data


def _optional_user(
    naradmuni_session: str | None = Cookie(default=None, alias=COOKIE_NAME),
    db: Session = Depends(get_db),
) -> User | None:
    if not naradmuni_session:
        return None
    uid = decode_access_token(naradmuni_session)
    if uid is None:
        return None
    return db.query(User).filter(User.id == uid).first()


async def _localize_spoken(text: str, target_lang: str) -> str:
    """Translate generated English text to any regional/global language (other than built-in hi/en)."""
    if target_lang in ("en", "hi", ""):
        return text
    from app.api.routes.ui import translate_text

    return await translate_text(text, target_lang)


def _format_stock_spoken_summary(res: Any, language: str) -> str:
    name = res.overview.name
    sector = res.overview.sector or "Indian equity"
    price = res.overview.price
    chg = res.overview.change_pct
    score = res.score
    label = res.label
    conf = res.confidence
    trend = res.technicals.latest.trend_state
    rsi = res.technicals.latest.rsi14
    sup = res.levels.support[0] if res.levels.support else None
    res_lvl = res.levels.resistance[0] if res.levels.resistance else None
    pe = res.fundamentals.pe_ratio
    roe = res.fundamentals.roe_pct
    de = res.fundamentals.debt_to_equity
    bt_ret = res.backtest.test_period.total_return_pct
    bh_ret = res.backtest.test_period.buy_hold_return_pct

    reasons = " ".join(res.reasons_for[:2]) if res.reasons_for else ""
    risks = " ".join(res.risks[:2]) if res.risks else ""
    top_news = res.news.items[0].title if getattr(res, "news", None) and res.news.items else ""

    if language == "hi":
        px_part = f"वर्तमान भाव {price} रुपये है" if price is not None else "भाव अभी उपलब्ध नहीं है"
        chg_part = f" (आज {chg:+.2f}% बदलाव)" if chg is not None else ""
        tech_part = f"तकनीकी रुझान {trend} है" + (f" और RSI {rsi} पर है।" if rsi is not None else "।")
        lvl_part = (
            f" मुख्य सपोर्ट {sup} और रेज़िस्टेंस {res_lvl} के पास है।"
            if sup or res_lvl
            else ""
        )
        fund_part = (
            f" फंडामेंटल में P/E {pe if pe is not None else 'उपलब्ध नहीं'}, "
            f"ROE {f'{roe}%' if roe is not None else 'उपलब्ध नहीं'}, और कर्ज़-से-इक्विटी {de if de is not None else 'उपलब्ध नहीं'} है।"
        )
        bt_part = f" 5-वर्षीय बैकटेस्ट (backtest) में रणनीति ने {bt_ret}% जबकि बाय-एंड-होल्ड ने {bh_ret}% रिटर्न दिया।"
        news_part = f" ताज़ा समाचार: {top_news}।" if top_news else ""
        return (
            f"{name} ({sector}) — {px_part}{chg_part}। "
            f"नारदमुनि रिसर्च स्कोर 100 में से {score} है, जो अभी {label} संकेत ({conf} कॉन्फिडेंस) दर्शाता है। "
            f"{tech_part}{lvl_part}{fund_part}{bt_part}{news_part} "
            f"प्रमुख बिंदु: {reasons} "
            f"मुख्य जोखिम: {risks} "
            f"अमान्यकरण स्तर: {res.invalidation} "
            "यह केवल शैक्षिक विश्लेषण है, निवेश सलाह नहीं; बाज़ार में जोखिम निहित है।"
        )

    px_part = f"trading at ₹{price}" if price is not None else "price currently unavailable"
    chg_part = f" ({chg:+.2f}% today)" if chg is not None else ""
    tech_part = f"Technical trend is {trend}" + (f" with RSI at {rsi}." if rsi is not None else ".")
    lvl_part = f" Key support is near {sup} and resistance near {res_lvl}." if sup or res_lvl else ""
    fund_part = (
        f" Fundamentals show P/E of {pe if pe is not None else 'N/A'}, "
        f"ROE of {f'{roe}%' if roe is not None else 'N/A'}, and Debt/Equity of {de if de is not None else 'N/A'}."
    )
    bt_part = f" In the backtest out-of-sample period, the primary strategy returned {bt_ret}% vs {bh_ret}% buy-and-hold."
    news_part = f" Latest headline: {top_news}." if top_news else ""
    return (
        f"{name}, from the {sector} sector, is {px_part}{chg_part}. "
        f"Naradmuni score is {score} out of 100, giving a {label} signal with {conf} confidence. "
        f"{tech_part}{lvl_part}{fund_part}{bt_part}{news_part} "
        f"Reasons for: {reasons} "
        f"Key risks: {risks} "
        f"Invalidation: {res.invalidation} "
        "This is an educational research signal, not investment advice."
    )


@router.get("/status")
async def voice_status(user: User | None = Depends(_optional_user)) -> dict[str, Any]:
    return {
        "enrolled": bool(user and user.voiceprint is not None),
        "authenticated": user is not None,
        "threshold": get_settings().voice_match_threshold,
    }


@router.post("/enroll", response_model=VoiceEnrollResponse)
@limiter.limit("10/minute")
async def enroll_voice(
    request: Request,
    files: list[UploadFile] = File(...),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> VoiceEnrollResponse:
    verify_cookie_origin(request)
    if not (3 <= len(files) <= 5):
        raise HTTPException(
            status_code=422,
            detail="Please provide between 3 and 5 short voice samples.",
        )

    clips: list[bytes] = []
    for f in files:
        clips.append(await _read_validated_audio(f))

    try:
        embedding_bytes = await asyncio.to_thread(voice_speaker.enroll_embeddings, clips)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    finally:
        clips.clear()

    existing = (
        db.query(Voiceprint).filter(Voiceprint.user_id == current_user.id).first()
    )
    if existing is not None:
        existing.embedding = embedding_bytes
    else:
        db.add(Voiceprint(user_id=current_user.id, embedding=embedding_bytes))
    db.commit()

    dim = int(len(embedding_bytes) // np.dtype(np.float32).itemsize)
    return VoiceEnrollResponse(status="enrolled", samples_used=len(files), embedding_dim=dim)


@router.delete("/profile")
async def delete_voice_profile(
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, str]:
    verify_cookie_origin(request)
    vp = db.query(Voiceprint).filter(Voiceprint.user_id == current_user.id).first()
    if vp is not None:
        db.delete(vp)
        db.commit()
    return {"status": "deleted"}


@router.post("/verify-test")
@limiter.limit("15/minute")
async def verify_voice_test(
    request: Request,
    audio: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
) -> dict[str, Any]:
    """Let the signed-in owner test whether their live mic matches the saved voiceprint."""
    if current_user.voiceprint is None:
        raise HTTPException(status_code=404, detail="No voiceprint enrolled yet.")
    audio_bytes = await _read_validated_audio(audio)
    matched, sim = await asyncio.to_thread(
        voice_speaker.verify_speaker, audio_bytes, current_user.voiceprint.embedding
    )
    return {
        "matched": matched,
        "similarity": sim,
        "threshold": get_settings().voice_match_threshold,
    }


@router.post("/command", response_model=VoiceCommandResponse)
@limiter.limit("10/minute")
async def voice_command(
    request: Request,
    audio: UploadFile | None = File(default=None),
    transcript_hint: str = Form(default=""),
    active_symbol: str = Form(default=""),
    language_hint: str = Form(default=""),
    output_lang: str = Form(default=""),
    user: User | None = Depends(_optional_user),
) -> VoiceCommandResponse:
    audio_bytes = b""
    if audio is not None:
        audio_bytes = await _read_validated_audio(audio)

    similarity: float | None = None
    if user is not None and user.voiceprint is not None:
        if not audio_bytes:
            return VoiceCommandResponse(
                verified=False,
                similarity=0.0,
                transcript="",
                intent="unknown",
                spoken_summary="Sorry, I can only respond to the owner's voice.",
            )
        matched, sim = await asyncio.to_thread(
            voice_speaker.verify_speaker, audio_bytes, user.voiceprint.embedding
        )
        similarity = sim
        if not matched:
            return VoiceCommandResponse(
                verified=False,
                similarity=sim,
                transcript="",
                intent="unknown",
                spoken_summary="Sorry, I can only respond to the owner's voice.",
            )

    clean_hint = transcript_hint.strip()[:300]
    transcript = ""
    if clean_hint:
        # Fast path: if browser transcript already resolves cleanly to a stock/market command,
        # avoid re-running slow CPU audio transcription on the same clip.
        hint_parsed = voice_intent.rule_parse_intent(clean_hint)
        if hint_parsed.intent != "unknown":
            transcript = clean_hint

    if not transcript and audio_bytes:
        transcript = await asyncio.to_thread(
            voice_stt.transcribe_audio_sync,
            audio_bytes,
            allow_download=False,
        )
    if not transcript and clean_hint:
        transcript = clean_hint

    # Drop raw audio buffer immediately
    audio_bytes = b""

    if not transcript:
        return VoiceCommandResponse(
            verified=True,
            similarity=similarity,
            transcript="",
            intent="unknown",
            language="hi",
            spoken_summary="Maaf kijiye, dobara bolenge?",
        )

    parsed = await voice_intent.parse_voice_intent(transcript)
    explicit_lang = output_lang.strip().lower().split("-")[0]
    hint_lang = language_hint.strip().lower().split("-")[0]
    # Explicit user selection in Voice Assistant overrides auto-detected spoken language
    reply_lang: str = explicit_lang or (hint_lang if hint_lang and hint_lang != "auto" else parsed.language)

    if parsed.intent == "global_market":
        macro = await global_macro.get_global_macro_snapshot()
        g_hl = "; ".join((macro.get("global_headlines") or [])[:2])
        in_hl = "; ".join((macro.get("india_headlines") or [])[:2])
        summary = (
            f"अंतरराष्ट्रीय और भारतीय बाज़ार के ताज़ा संकेत: {macro.get('summary')}। "
            f"प्रमुख ग्लोबल खबरें: {g_hl or 'उपलब्ध नहीं'}। भारत की मुख्य खबरें: {in_hl or 'उपलब्ध नहीं'}।"
            if reply_lang == "hi"
            else f"Live global and India market cues: {macro.get('summary')}. "
            f"Top global headlines: {g_hl or 'N/A'}. India market news: {in_hl or 'N/A'}."
        )
        summary = await _localize_spoken(summary, reply_lang)
        return VoiceCommandResponse(
            verified=True,
            similarity=similarity,
            transcript=transcript,
            intent="global_market",
            language=reply_lang,
            spoken_summary=summary,
            redirect_to="/live",
            data=macro,
        )

    if parsed.intent == "market_gainers":
        gainers = scanner.get_scanner_list("gainers").items[:3]
        names = ", ".join(f"{x.symbol.removesuffix('.NS')} ({x.change_pct:+.1f}%)" for x in gainers)
        summary = (
            f"आज के शीर्ष बढ़त वाले शेयर हैं: {names or 'डेटा अभी लोड हो रहा है'}।"
            if reply_lang == "hi"
            else f"Today's top gainers include: {names or 'loading snapshot'}."
        )
        summary = await _localize_spoken(summary, reply_lang)
        return VoiceCommandResponse(
            verified=True,
            similarity=similarity,
            transcript=transcript,
            intent="market_gainers",
            language=reply_lang,
            spoken_summary=summary,
            redirect_to="/live",
            data={"items": [x.model_dump() for x in gainers]},
        )

    if parsed.intent == "market_losers":
        losers = scanner.get_scanner_list("losers").items[:3]
        names = ", ".join(f"{x.symbol.removesuffix('.NS')} ({x.change_pct:+.1f}%)" for x in losers)
        summary = (
            f"आज सबसे अधिक गिरावट वाले शेयर हैं: {names or 'डेटा अभी लोड हो रहा है'}।"
            if reply_lang == "hi"
            else f"Today's top losers include: {names or 'loading snapshot'}."
        )
        summary = await _localize_spoken(summary, reply_lang)
        return VoiceCommandResponse(
            verified=True,
            similarity=similarity,
            transcript=transcript,
            intent="market_losers",
            language=reply_lang,
            spoken_summary=summary,
            redirect_to="/live",
            data={"items": [x.model_dump() for x in losers]},
        )

    if parsed.intent == "market_signals":
        sigs = scanner.get_scanner_list("signals").items[:3]
        names = ", ".join(f"{x.symbol.removesuffix('.NS')} (score {x.quick_score})" for x in sigs)
        summary = (
            f"अभी मज़बूत सकारात्मक संकेतों में ये शेयर शामिल हैं: {names or 'लाइव स्कैनर देख सकते हैं'}।"
            if reply_lang == "hi"
            else f"Top bullish scanner signals right now: {names or 'open Live Market tab'}."
        )
        summary = await _localize_spoken(summary, reply_lang)
        return VoiceCommandResponse(
            verified=True,
            similarity=similarity,
            transcript=transcript,
            intent="market_signals",
            language=reply_lang,
            spoken_summary=summary,
            redirect_to="/live",
            data={"items": [x.model_dump() for x in sigs]},
        )

    if parsed.intent == "open_watchlist":
        summary = (
            "आपकी वॉचलिस्ट खोल रहा हूँ।"
            if reply_lang == "hi"
            else "Opening your watchlist."
        )
        summary = await _localize_spoken(summary, reply_lang)
        return VoiceCommandResponse(
            verified=True,
            similarity=similarity,
            transcript=transcript,
            intent="open_watchlist",
            language=reply_lang,
            spoken_summary=summary,
            redirect_to="/watchlist",
        )

    if parsed.intent == "ask_followup":
        clean_active = active_symbol.strip()
        if clean_active:
            matches, _ = symbols.search_symbols(clean_active, limit=1)
            target_sym = matches[0][0].symbol if matches else clean_active.upper()
            qa = await analysis.answer_stock_question(target_sym, transcript, lang=reply_lang)
            return VoiceCommandResponse(
                verified=True,
                similarity=similarity,
                transcript=transcript,
                intent="ask_followup",
                language=reply_lang,
                symbol=target_sym,
                spoken_summary=qa.answer,
                data={"provider_used": qa.provider_used},
            )
        summary = (
            "किस कंपनी के बारे में पूछ रहे हैं? जैसे बोलें: आईटीसी या टाटा मोटर्स में कोई नई खबर है?"
            if reply_lang == "hi"
            else "Which company are you asking about? For example say: check ITC or Tata Motors news."
        )
        summary = await _localize_spoken(summary, reply_lang)
        return VoiceCommandResponse(
            verified=True,
            similarity=similarity,
            transcript=transcript,
            intent="ask_followup",
            language=reply_lang,
            spoken_summary=summary,
        )

    if parsed.intent == "analyze_stock" and parsed.symbol_text:
        matches, clarify = symbols.search_symbols(parsed.symbol_text, limit=3)
        if not matches:
            msg = await _localize_spoken(
                "माफ़ कीजिए, शेयर का नाम स्पष्ट नहीं समझ आया। कृपया दोबारा बोलेंगे?"
                if reply_lang == "hi"
                else "Sorry, I did not recognize that share name. Could you say it again?",
                reply_lang,
            )
            return VoiceCommandResponse(
                verified=True,
                similarity=similarity,
                transcript=transcript,
                intent="unknown",
                language=reply_lang,
                spoken_summary=msg,
            )
        if clarify and len(matches) >= 2:
            cands = [VoiceCandidate(symbol=e.symbol, name=e.name) for e, _ in matches[:3]]
            opts = ", ".join(c.name.replace(" Ltd.", "") for c in cands)
            msg = await _localize_spoken(
                f"क्या आपका मतलब इनमें से किसी शेयर से है: {opts}?"
                if reply_lang == "hi"
                else f"Did you mean one of these shares: {opts}?",
                reply_lang,
            )
            return VoiceCommandResponse(
                verified=True,
                similarity=similarity,
                transcript=transcript,
                intent="analyze_stock",
                language=reply_lang,
                clarify=True,
                candidates=cands,
                spoken_summary=msg,
            )

        target_sym = matches[0][0].symbol
        period = PeriodEnum(parsed.timeframe) if parsed.timeframe else PeriodEnum.Y1
        res = await analysis.get_full_analysis(target_sym, period=period, lang=reply_lang)
        if parsed.is_question:
            qa = await analysis.answer_stock_question(
                target_sym, transcript, lang=reply_lang, analysis_resp=res
            )
            summary = qa.answer
        else:
            summary = await _localize_spoken(_format_stock_spoken_summary(res, reply_lang), reply_lang)
        return VoiceCommandResponse(
            verified=True,
            similarity=similarity,
            transcript=transcript,
            intent="analyze_stock",
            language=reply_lang,
            symbol=target_sym,
            spoken_summary=summary,
            redirect_to=f"/search?symbol={target_sym}",
            data={
                "symbol": res.symbol,
                "score": res.score,
                "label": res.label,
                "confidence": res.confidence,
            },
        )

    fallback_msg = await _localize_spoken(
        "माफ़ कीजिए, मैं स्पष्ट नहीं समझ पाया। कृपया दोबारा बोलेंगे?"
        if reply_lang == "hi"
        else "Sorry, I did not catch that clearly. Could you please repeat?",
        reply_lang,
    )
    return VoiceCommandResponse(
        verified=True,
        similarity=similarity,
        transcript=transcript,
        intent="unknown",
        language=reply_lang,
        spoken_summary=fallback_msg,
    )
