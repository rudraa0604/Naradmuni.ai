from __future__ import annotations

import logging
import re

from app.schemas.voice import ParsedVoiceIntent
from app.services.llm import generate_json
from app.services.symbols import devanagari_to_roman, load_all_aliases, search_symbols

logger = logging.getLogger("naradmuni.voice_intent")

INTENT_SYSTEM_PROMPT = (
    "You convert a spoken request (Hindi, English or Hinglish) into JSON.\n"
    "Intents: analyze_stock, market_gainers, market_losers, market_signals, open_watchlist, unknown.\n"
    'Return: {"intent":"...","symbol_text":"company as spoken or null","timeframe":"1M|6M|1Y|5Y|null","language":"hi|en"}\n'
    "Examples:\n"
    '"Tata Motors lene layak hai kya, poori research batao" -> {"intent":"analyze_stock","symbol_text":"Tata Motors","timeframe":null,"language":"hi"}\n'
    '"हेलो नारद मुझे बैंक ऑफ इंडिया के बारे में बताओ" -> {"intent":"analyze_stock","symbol_text":"Bank of India","timeframe":null,"language":"hi"}\n'
    '"aaj sabse zyada kaun badh raha hai" -> {"intent":"market_gainers","symbol_text":null,"timeframe":null,"language":"hi"}\n'
    "Return ONLY JSON."
)

HINDI_HINT_WORDS = {
    "kya", "hai", "batao", "bata", "kaun", "badh", "gir", "aaj", "poori",
    "puri", "lene", "layak", "ke", "ka", "ki", "aur", "share", "kaisa",
    "dekho", "dikhao", "mera", "meri", "watchlist", "sabse", "zyada",
    "chala", "raha", "kholo", "mein", "kaunsa", "saal", "mahine",
    "yeh", "ye", "mujhe", "mujhko", "baare", "bare", "samjhao", "sunao", "padh",
    "arey", "yaar", "acha", "bhai", "nayi", "naya", "koi", "khabar",
    "badhne", "badhega", "girega", "sakta", "kal", "gathbandhan",
}

QUESTION_KEYWORDS = {
    "news", "khabar", "deal", "deals", "order", "orders", "offer", "offers",
    "partner", "partnership", "tie-up", "tie", "trade", "agreement", "sign",
    "signed", "contract", "global", "international", "nasdaq", "crude",
    "badh", "badhne", "badhega", "girega", "kal", "tomorrow", "up", "rise",
    "fall", "outlook", "target", "support", "resistance", "risk", "fundamental",
    "pe", "roe", "debt", "kyon", "kyun", "why",
    "न्यूज़", "खबर", "खबरें", "डील", "ऑर्डर", "ऑफर", "गठबंधन", "ट्रेड",
    "साइन", "ग्लोबल", "इंटरनेशनल", "अंतरराष्ट्रीय", "विदेशी", "बढ़ने", "बढ़ेगा",
    "गिरेगा", "कल", "क्यों", "रिस्क", "सपोर्ट",
}

FILLER_WORDS = {
    "hello", "helo", "hi", "hey", "narad", "naarad", "narada", "narath", "narat",
    "nared", "marad", "naradji", "naradmuni", "yes", "sir", "ji",
    "arey", "are", "yaar", "acha", "achha", "accha", "bhai", "dost", "ok", "okay",
    "check", "analyze", "analyse", "research", "share", "shares", "stock", "stocks",
    "company", "compani", "lene", "layak", "hai", "hain", "ho", "kya", "aur",
    "poori", "puri", "poora", "pura", "batao", "bata", "bataiye", "batana", "bataen",
    "samjhao", "padh", "padho", "padhkar", "sunao", "please", "plz", "show",
    "tell", "me", "the", "of", "for", "about", "ka", "ke", "ki", "ko", "se",
    "history", "price", "signal", "kaisa", "kaisi", "kaise", "dekho", "dikhao",
    "chart", "fundamental", "fundamentals", "karo", "par", "aaj", "abhi",
    "mera", "meri", "mere", "mujhe", "mujhko", "humein", "hume", "humko",
    "yeh", "ye", "woh", "wo", "is", "us", "iske", "uska", "baare", "bare", "mein", "me",
    "kaunsa", "kaun", "sa", "give", "full", "detail", "details", "sab", "kuch",
    "ek", "zara", "jara", "to", "do", "den", "a", "1m", "6m", "1y", "5y",
    "saal", "mahine", "month", "months", "year", "years",
    "nayi", "naya", "koi", "khabar", "news", "offer", "order", "deal", "deals",
    "partnership", "gathbandhan", "trade", "sign", "signed", "hui", "hua", "hona",
    "hone", "wala", "wali", "badhne", "badhega", "girega", "sakta", "sakti", "kal",
    "global", "international", "milega", "milne", "wale", "na", "any", "new",
    "latest", "update", "going", "will", "rise", "up", "down",
    # Devanagari Hindi fillers
    "हेलो", "हैलो", "हाय", "नारद", "नारदजी", "नारदमुनि", "जी", "सर", "हाँ", "हां",
    "अरे", "यार", "अच्छा", "भाई", "दोस्त", "ठीक", "मुझे", "मुझको", "हमें", "हमको",
    "मेरा", "मेरी", "मेरे", "यह", "ये", "वह", "वो", "इस", "उस", "इसके", "उसके",
    "कंपनी", "शेयर", "शेयरों", "स्टॉक", "स्टॉक्स", "के", "का", "की", "को", "में", "मे",
    "से", "पर", "और", "एक", "बारे", "बताओ", "बताइए", "बताना", "बता", "बताएं",
    "समझाओ", "सुनाओ", "दिखाओ", "देखो", "खोलो", "पढ़ो", "पढ़के", "पढ़कर", "करो", "दो", "दें",
    "प्लीज", "ज़रा", "जरा", "क्या", "कैसा", "कैसी", "कैसे", "है", "हैं", "हो", "लायक", "लेने",
    "अच्छा", "खराब", "पूरी", "पूरा", "रिसर्च", "न्यूज़", "न्यूज", "खबर", "खबरें", "प्राइस",
    "भाव", "दाम", "चार्ट", "हिस्ट्री", "आज", "अभी", "साल", "महीने",
    "नई", "नया", "कोई", "ऑर्डर", "ऑफर", "डील", "गठबंधन", "ट्रेड", "साइन",
    "हुआ", "हुई", "होने", "मिलने", "वाला", "वाली", "वाले", "बढ़ने", "बढ़ेगा", "गिरेगा",
    "सकता", "सकती", "कल", "आगे", "इंटरनेशनल", "ग्लोबल", "अंतरराष्ट्रीय", "विदेशी",
    "किसी", "मतलब", "रिलेटेड", "कुछ", "ताजा", "ताज़ा", "भी", "तो", "ना",
}


def _detect_language(text: str) -> str:
    if any("\u0900" <= ch <= "\u097f" for ch in text):
        return "hi"
    words = set(re.findall(r"[a-zA-Z]+", text.lower()))
    if len(words & HINDI_HINT_WORDS) >= 2:
        return "hi"
    return "en"


def _alias_matches(alias_key: str, lower_text: str) -> bool:
    if alias_key.isascii() and len(alias_key) <= 4 and alias_key.isalpha():
        return bool(re.search(rf"\b{re.escape(alias_key)}\b", lower_text))
    return alias_key in lower_text


def _has_question_intent(text: str) -> bool:
    lower = text.lower()
    words = set(re.findall(r"[a-zA-Z0-9_\u0900-\u097f-]+", lower))
    return bool(words & QUESTION_KEYWORDS) or any(k in lower for k in ("tie-up", "बढ़ने वाला", "कोई न्यूज़", "कोई खबर", "नई खबर"))


def rule_parse_intent(transcript: str) -> ParsedVoiceIntent:
    """Fast local regex + alias + Devanagari/Hinglish fuzzy parser (runs first with zero LLM cost)."""
    text = transcript.strip()
    lower = text.lower()
    lang = _detect_language(text)
    is_q = _has_question_intent(text)

    if any(
        k in lower
        for k in (
            "gainer", "badh raha", "badh rahe", "top gainers", "up today",
            "sabse zyada badh", "upar ja raha", "tezi mein", "बढ़ रहा", "तेज़ी में",
            "गेनर", "गेनर्स", "बढ़त वाले", "सबसे ज्यादा बढ़", "सबसे अधिक बढ़",
        )
    ):
        return ParsedVoiceIntent(intent="market_gainers", language=lang)  # type: ignore[arg-type]

    if any(
        k in lower
        for k in (
            "loser", "gir raha", "gir rahe", "top losers", "down today",
            "sabse zyada gir", "niche ja raha", "गिर रहा", "मंदी में",
            "लूज़र", "लूजर", "लूजर्स", "गिरावट वाले", "सबसे ज्यादा गिर", "सबसे अधिक गिर",
        )
    ):
        return ParsedVoiceIntent(intent="market_losers", language=lang)  # type: ignore[arg-type]

    if any(
        k in lower
        for k in (
            "market signal", "bullish signal", "scanner", "live market",
            "achhe share", "aaj ke signal", "signals", "मौका", "सिग्नल", "स्कैनर",
        )
    ):
        return ParsedVoiceIntent(intent="market_signals", language=lang)  # type: ignore[arg-type]

    if "watchlist" in lower or "वॉचलिस्ट" in text:
        return ParsedVoiceIntent(intent="open_watchlist", language=lang)  # type: ignore[arg-type]

    timeframe = None
    if re.search(r"\b(5\s*year|5\s*saal|5y)\b", lower) or "5 साल" in text:
        timeframe = "5Y"
    elif re.search(r"\b(1\s*year|1\s*saal|1y)\b", lower) or "1 साल" in text:
        timeframe = "1Y"
    elif re.search(r"\b(6\s*month|6\s*mahine|6m)\b", lower) or "6 महीने" in text:
        timeframe = "6M"
    elif re.search(r"\b(1\s*month|1\s*mahine|1m)\b", lower) or "1 महीने" in text:
        timeframe = "1M"

    # Explicit global market / option chain queries check before fuzzy symbol search
    if any(
        k in lower
        for k in (
            "global market", "international market", "international news", "us market",
            "over global", "world market", "इंटरनेशनल", "अंतरराष्ट्रीय", "ग्लोबल मार्केट", "ऑल ओवर ग्लोबल",
        )
    ):
        return ParsedVoiceIntent(intent="global_market", language=lang, is_question=True)  # type: ignore[arg-type]

    aliases = load_all_aliases()
    roman_full = devanagari_to_roman(text).lower()
    for alias_key in sorted(aliases.keys(), key=len, reverse=True):
        if _alias_matches(alias_key, lower) or _alias_matches(alias_key, roman_full):
            return ParsedVoiceIntent(
                intent="analyze_stock",
                symbol_text=alias_key,
                timeframe=timeframe,  # type: ignore[arg-type]
                language=lang,  # type: ignore[arg-type]
                is_question=is_q,
            )

    tokens = [w for w in re.split(r"[\s,?!.।]+", text) if w and w.lower() not in FILLER_WORDS]
    candidate = " ".join(tokens).strip()
    if candidate:
        for query_variant in (candidate, devanagari_to_roman(candidate)):
            q_clean = query_variant.strip()
            if not q_clean:
                continue
            matches, _ = search_symbols(q_clean, limit=3)
            if matches and matches[0][1] >= 75.0:
                return ParsedVoiceIntent(
                    intent="analyze_stock",
                    symbol_text=q_clean,
                    timeframe=timeframe,  # type: ignore[arg-type]
                    language=lang,  # type: ignore[arg-type]
                    is_question=is_q,
                )

    if any(
        k in lower
        for k in (
            "option chain", "option market", "options chain", "ऑप्शन चेन", "ऑप्शन मार्केट",
        )
    ):
        return ParsedVoiceIntent(
            intent="analyze_stock",
            symbol_text="nifty",
            timeframe=timeframe,  # type: ignore[arg-type]
            language=lang,  # type: ignore[arg-type]
            is_question=is_q,
        )

    if is_q or any(
        k in lower
        for k in ("is par", "iske", "iska", "इस पर", "इसमें", "इसके", "इसका", "क्या ये", "kya ye")
    ):
        return ParsedVoiceIntent(intent="ask_followup", language=lang, is_question=True)  # type: ignore[arg-type]

    return ParsedVoiceIntent(intent="unknown", language=lang)  # type: ignore[arg-type]


async def parse_voice_intent(transcript: str) -> ParsedVoiceIntent:
    """Run rule-based parser first; call free LLM chain ONLY if rule parser returns unknown."""
    text = transcript.strip()
    if not text:
        return ParsedVoiceIntent(intent="unknown", language="en")

    rule_res = rule_parse_intent(text)
    if rule_res.intent != "unknown":
        return rule_res

    llm_dict = await generate_json(
        INTENT_SYSTEM_PROMPT,
        text,
        ParsedVoiceIntent,
        task="voice_intent",
        public_data_only=True,
        rules_fallback=lambda: rule_res.model_dump(),
    )
    try:
        return ParsedVoiceIntent.model_validate(llm_dict)
    except Exception:
        return rule_res
