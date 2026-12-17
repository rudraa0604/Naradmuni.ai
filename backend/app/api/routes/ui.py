from __future__ import annotations

import threading
from cachetools import TTLCache
from fastapi import APIRouter, Request
from pydantic import BaseModel, Field

from app.core.rate_limit import limiter
from app.services.llm import generate_json

router = APIRouter(prefix="/ui", tags=["ui"])

_trans_lock = threading.Lock()
_trans_cache: TTLCache[str, str] = TTLCache(maxsize=5000, ttl=86400)

LANG_NAMES: dict[str, str] = {
    "hi": "Hindi (Devanagari script, natural conversational tone)",
    "en": "English",
    "hinglish": "Hinglish (Hindi written clearly in Roman script)",
    "mr": "Marathi (Devanagari script)",
    "gu": "Gujarati",
    "ta": "Tamil",
    "te": "Telugu",
    "bn": "Bengali",
    "kn": "Kannada",
    "pa": "Punjabi (Gurmukhi)",
    "es": "Spanish",
    "fr": "French",
    "ar": "Arabic",
    "ja": "Japanese",
}


class TranslateBatchRequest(BaseModel):
    target_lang: str = Field(min_length=2, max_length=16)
    texts: list[str] = Field(min_length=1, max_length=60)


class _TranslateBatchOut(BaseModel):
    translations: list[str]


@router.post("/translate")
@limiter.limit("30/minute")
async def translate_ui_batch(request: Request, body: TranslateBatchRequest) -> dict[str, list[str]]:
    """Translate public UI labels to any supported language via free LLM cache."""
    lang = body.target_lang.strip().lower()
    lang_desc = LANG_NAMES.get(lang, lang)
    items = [t[:280] for t in body.texts]

    missing_indices: list[int] = []
    results = list(items)
    with _trans_lock:
        for idx, txt in enumerate(items):
            key = f"{lang}:{txt}"
            if key in _trans_cache:
                results[idx] = _trans_cache[key]
            else:
                missing_indices.append(idx)

    if not missing_indices:
        return {"translations": results}

    missing_texts = [items[i] for i in missing_indices]
    prompt = (
        f"Translate the JSON array of UI strings into {lang_desc}. "
        "Keep brand names like 'Naradmuni.ai', ticker symbols like 'TCS.NS', and numbers untouched. "
        "Keep Bullish/Neutral/Bearish educational and never add financial advice. "
        'Return ONLY JSON: {"translations": ["...", "..."]} with exact same length and order.'
    )

    out = await generate_json(
        prompt,
        f"Strings: {missing_texts}",
        _TranslateBatchOut,
        task="explain_simple",
        public_data_only=True,
        rules_fallback=lambda: {"translations": missing_texts},
    )

    translated = out.get("translations") or missing_texts
    if len(translated) != len(missing_texts):
        translated = missing_texts

    with _trans_lock:
        for src_idx, tr_text in zip(missing_indices, translated, strict=False):
            clean = str(tr_text).strip() or items[src_idx]
            results[src_idx] = clean
            _trans_cache[f"{lang}:{items[src_idx]}"] = clean

    return {"translations": results}
