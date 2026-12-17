from __future__ import annotations

import logging
import math
import re
from typing import Any

from app.schemas.fundamentals_news import EventType

logger = logging.getLogger("naradmuni.sentiment")
_finbert_pipeline: Any = None
_finbert_checked = False


def _try_finbert_score(title: str) -> float | None:
    """Optional lazy CPU FinBERT hook; falls back to lexicon if transformers/torch unavailable."""
    global _finbert_pipeline, _finbert_checked
    if not _finbert_checked:
        _finbert_checked = True
        try:
            from transformers import pipeline  # type: ignore

            _finbert_pipeline = pipeline(
                "sentiment-analysis",
                model="ProsusAI/finbert",
                device=-1,
            )
        except Exception:
            _finbert_pipeline = None
    if _finbert_pipeline is None:
        return None
    try:
        res = _finbert_pipeline(title[:256])[0]
        lbl = str(res.get("label", "")).lower()
        conf = float(res.get("score", 0.5))
        if lbl == "positive":
            return round(conf, 2)
        if lbl == "negative":
            return round(-conf, 2)
        return 0.0
    except Exception:
        return None

# VADER-style weighted financial lexicon (English + Hindi/Hinglish) — zero LLM calls needed
LEXICON: dict[str, float] = {
    # Strong positive
    "beat": 2.2,
    "beats": 2.2,
    "surge": 2.4,
    "surges": 2.4,
    "rally": 2.2,
    "rallies": 2.2,
    "record": 1.9,
    "breakout": 2.0,
    "upgrade": 2.2,
    "upgrades": 2.2,
    "outperform": 2.0,
    "buyback": 1.8,
    "dividend": 1.5,
    "awarded": 1.9,
    "wins": 2.0,
    "win": 1.8,
    # Moderate positive
    "growth": 1.5,
    "profit": 1.6,
    "profits": 1.6,
    "gain": 1.4,
    "gains": 1.4,
    "rise": 1.4,
    "rises": 1.4,
    "jump": 1.8,
    "jumps": 1.8,
    "strong": 1.5,
    "expansion": 1.5,
    "partnership": 1.4,
    "approval": 1.6,
    "order": 1.5,
    "orders": 1.5,
    "bullish": 2.0,
    "recovery": 1.4,
    # Hindi / Hinglish positive
    "tezi": 2.0,
    "munafa": 1.8,
    "badhotari": 1.6,
    "uchhal": 1.8,
    "majboot": 1.6,
    "mazboot": 1.6,
    "फायदा": 1.7,
    "मुनाफा": 1.8,
    "तेजी": 2.0,
    "बढ़त": 1.6,
    # Strong negative
    "fraud": -3.2,
    "scam": -3.2,
    "default": -3.0,
    "bankruptcy": -3.2,
    "crash": -2.8,
    "slump": -2.4,
    "slumps": -2.4,
    "probe": -2.2,
    "raid": -2.4,
    "penalty": -2.2,
    "fine": -1.8,
    "downgrade": -2.3,
    "downgrades": -2.3,
    "lawsuit": -2.0,
    # Moderate negative
    "loss": -1.9,
    "losses": -1.9,
    "fall": -1.5,
    "falls": -1.5,
    "drop": -1.6,
    "drops": -1.6,
    "decline": -1.6,
    "declines": -1.6,
    "miss": -1.8,
    "misses": -1.8,
    "weak": -1.5,
    "resigns": -1.8,
    "resignation": -1.8,
    "warning": -1.7,
    "debt": -1.0,
    "bearish": -2.0,
    "sebi": -1.4,
    "concern": -1.2,
    # Hindi / Hinglish negative
    "mandi": -2.0,
    "ghata": -1.9,
    "nuksan": -2.0,
    "giravat": -1.8,
    "ghotala": -3.0,
    "kamzor": -1.6,
    "गिरावट": -1.8,
    "नुकसान": -2.0,
    "घाटा": -1.9,
}

NEGATIONS = {"not", "no", "never", "neither", "nahi", "na", "without", "fails"}
BOOSTERS = {"very": 1.3, "sharply": 1.4, "strongly": 1.3, "massive": 1.4, "huge": 1.3, "zyada": 1.3}


def score_headline_local(title: str) -> tuple[float, EventType, str]:
    """Score a news headline locally using a VADER-style + Hinglish financial lexicon."""
    lower = title.lower()
    tokens = re.findall(r"[\w\u0900-\u097f]+", lower)

    valence = 0.0
    for i, tok in enumerate(tokens):
        base = LEXICON.get(tok, 0.0)
        if base == 0.0:
            continue
        prev = tokens[i - 1] if i > 0 else ""
        prev2 = tokens[i - 2] if i > 1 else ""
        if prev in BOOSTERS:
            base *= BOOSTERS[prev]
        if prev in NEGATIONS or prev2 in NEGATIONS:
            base *= -0.75
        valence += base

    # VADER normalization: x / sqrt(x^2 + 15) maps smoothly into (-1, 1)
    score = valence / math.sqrt(valence * valence + 15.0) if valence != 0.0 else 0.0

    event_type: EventType = "other"
    if any(w in lower for w in ("fraud", "scam", "default", "ghotala")):
        event_type = "fraud"
        score = min(score, -0.6)
    elif any(w in lower for w in ("sebi", "probe", "raid", "penalty", "regulatory", "fine")):
        event_type = "regulatory"
        score = min(score, -0.45)
    elif any(w in lower for w in ("q1", "q2", "q3", "q4", "results", "profit", "revenue", "earnings", "munafa")):
        event_type = "results"
    elif any(w in lower for w in ("order", "contract", "deal", "awarded", "wins")):
        event_type = "order"
    elif any(w in lower for w in ("upgrade", "downgrade", "target", "rating")):
        event_type = "rating"
    elif any(w in lower for w in ("ceo", "cfo", "md", "resign", "appoint", "promoter")):
        event_type = "management"
    elif any(w in lower for w in ("rbi", "inflation", "gdp", "tariff", "nifty", "sensex")):
        event_type = "macro"

    score = round(max(-1.0, min(1.0, score)), 2)
    if score > 0.15:
        one_line = "Headline carries a positive business signal."
    elif score < -0.15:
        one_line = "Headline flags a potential risk or negative trigger."
    else:
        one_line = "Informational headline with neutral tone."

    return score, event_type, one_line


async def classify_headlines(titles: list[str]) -> list[dict[str, Any]]:
    """Classify headlines locally (FinBERT when available, else VADER/Hinglish lexicon; 0 LLM calls)."""
    results: list[dict[str, Any]] = []
    for idx, title in enumerate(titles):
        sent, ev, line = score_headline_local(title)
        fb_score = _try_finbert_score(title)
        if fb_score is not None:
            sent = fb_score
        results.append(
            {
                "id": idx,
                "sentiment": sent,
                "event_type": ev,
                "one_line": line,
            }
        )
    return results
