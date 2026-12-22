import csv
import json
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from rapidfuzz import fuzz

DATA_DIR = Path(__file__).resolve().parents[2] / "data"


@dataclass(frozen=True)
class SymbolEntry:
    name: str
    symbol: str
    sector: str


@lru_cache(maxsize=1)
def load_symbols() -> list[SymbolEntry]:
    csv_path = DATA_DIR / "nifty500.csv"
    entries: list[SymbolEntry] = []
    if not csv_path.exists():
        return entries
    with csv_path.open("r", encoding="utf-8") as f:
        reader = csv.DictReader(f)
        for row in reader:
            sym = (row.get("symbol") or "").strip().upper()
            name = (row.get("name") or "").strip()
            sector = (row.get("sector") or "").strip()
            if sym and name:
                entries.append(SymbolEntry(name=name, symbol=sym, sector=sector))
    return entries


@lru_cache(maxsize=1)
def load_aliases() -> dict[str, str]:
    alias_path = DATA_DIR / "aliases.json"
    if not alias_path.exists():
        return {}
    raw = json.loads(alias_path.read_text(encoding="utf-8"))
    return {k.strip().lower(): v.strip().upper() for k, v in raw.items()}


@lru_cache(maxsize=1)
def symbol_map() -> dict[str, SymbolEntry]:
    return {entry.symbol: entry for entry in load_symbols()}


_DEVA_MAP = {
    "अ": "a", "आ": "aa", "इ": "i", "ई": "ee", "उ": "u", "ऊ": "oo", "ऋ": "ri",
    "ए": "e", "ऐ": "ai", "ओ": "o", "औ": "au", "ऑ": "o", "ॲ": "ae",
    "ा": "a", "ि": "i", "ी": "ee", "ु": "u", "ू": "oo", "ृ": "ri",
    "े": "e", "ै": "ai", "ो": "o", "ौ": "au", "ॉ": "o", "ं": "n", "ँ": "n", "ः": "h",
    "्": "", "़": "", "।": " ",
    "क": "k", "ख": "kh", "ग": "g", "घ": "gh", "ङ": "n",
    "च": "ch", "छ": "chh", "ज": "j", "झ": "jh", "ञ": "n",
    "ट": "t", "ठ": "th", "ड": "d", "ढ": "dh", "ण": "n",
    "त": "t", "थ": "th", "द": "d", "ध": "dh", "न": "n",
    "प": "p", "फ": "ph", "ब": "b", "भ": "bh", "म": "m",
    "य": "y", "र": "r", "ल": "l", "व": "v", "श": "sh",
    "ष": "sh", "स": "s", "ह": "h", "क्ष": "ksh", "त्र": "tr", "ज्ञ": "gy",
}


def devanagari_to_roman(text: str) -> str:
    """Best-effort transliteration for Hindi company names when matching NSE CSV."""
    if not any("\u0900" <= ch <= "\u097f" for ch in text):
        return text
    out: list[str] = []
    for ch in text:
        if ch in _DEVA_MAP:
            out.append(_DEVA_MAP[ch])
        else:
            out.append(ch)
    roman = "".join(out)
    # Normalize common Hindi phonetic spellings of English words
    roman = (
        roman.replace("baink", "bank")
        .replace("bynk", "bank")
        .replace("oph", "of")
        .replace("auph", "of")
        .replace("indiya", "india")
        .replace("stet", "state")
        .replace("pauvar", "power")
        .replace("motars", "motors")
        .replace("steel", "steel")
        .replace("pharma", "pharma")
        .replace("ph", "f")
    )
    return " ".join(roman.split())


def get_symbol_entry(symbol: str) -> SymbolEntry | None:
    sym = symbol.strip().upper()
    if not sym.endswith((".NS", ".BO")):
        sym = f"{sym}.NS"
    return symbol_map().get(sym)


def search_symbols(query: str, limit: int = 10) -> tuple[list[tuple[SymbolEntry, float]], bool]:
    """Search NSE stocks by symbol, alias, or fuzzy company name.

    Returns (matches, clarify_needed).
    """
    q = query.strip()
    if not q:
        return [], False

    q_lower = q.lower()
    q_upper = q.upper()
    entries = load_symbols()
    by_sym = symbol_map()
    aliases = load_aliases()

    # 1. Exact alias hit
    if q_lower in aliases and aliases[q_lower] in by_sym:
        exact = by_sym[aliases[q_lower]]
        # Include other fuzzy matches below so user still sees alternatives in autocomplete
        others = _fuzzy_rank(q, entries, exclude_symbol=exact.symbol, limit=limit - 1)
        return [(exact, 100.0), *others], False

    # 2. Exact symbol hit (with or without .NS/.BO)
    q_base = q_upper.removesuffix(".NS").removesuffix(".BO")
    for candidate_sym in (q_upper, q_base, f"{q_base}.NS", f"{q_base}.BO"):
        if candidate_sym in by_sym:
            exact = by_sym[candidate_sym]
            others = _fuzzy_rank(q_base, entries, exclude_symbol=exact.symbol, limit=limit - 1)
            return [(exact, 100.0), *others], False

    # 2b. Exact company name hit (so "Bank of India" never gets flagged ambiguous by "Central Bank of India")
    roman_q = devanagari_to_roman(q).lower()
    for entry in entries:
        e_low = entry.name.lower()
        e_clean = e_low.removesuffix(" ltd.").removesuffix(" limited").strip()
        if q_lower in (e_low, e_clean) or roman_q in (e_low, e_clean):
            others = _fuzzy_rank(q, entries, exclude_symbol=entry.symbol, limit=limit - 1)
            return [(entry, 100.0), *others], False

    # 3. Alias fuzzy match (helpful for Hinglish/Hindi partial queries)
    search_q = roman_q if any("\u0900" <= ch <= "\u097f" for ch in q) else q_lower
    alias_hits: dict[str, float] = {}
    for alias_text, sym in aliases.items():
        if sym not in by_sym:
            continue
        if q_lower in alias_text or search_q in alias_text:
            alias_hits[sym] = max(alias_hits.get(sym, 0.0), 94.0)
        else:
            score = max(
                float(fuzz.WRatio(q_lower, alias_text)),
                float(fuzz.WRatio(search_q, alias_text)),
            )
            if score >= 80.0:
                alias_hits[sym] = max(alias_hits.get(sym, 0.0), score)

    ranked = _fuzzy_rank(search_q, entries, alias_scores=alias_hits, limit=limit)
    clarify = False
    if len(ranked) >= 2:
        top_score = ranked[0][1]
        second_score = ranked[1][1]
        if top_score < 98.0 and (top_score - second_score) <= 10.0 and second_score >= 70.0:
            clarify = True
    return ranked, clarify


def _fuzzy_rank(
    query: str,
    entries: list[SymbolEntry],
    exclude_symbol: str | None = None,
    alias_scores: dict[str, float] | None = None,
    limit: int = 10,
) -> list[tuple[SymbolEntry, float]]:
    q_lower = query.lower()
    q_upper = query.upper()
    scored: list[tuple[SymbolEntry, float]] = []

    for entry in entries:
        if exclude_symbol and entry.symbol == exclude_symbol:
            continue
        base_sym = entry.symbol.removesuffix(".NS").removesuffix(".BO")
        name_lower = entry.name.lower()

        if base_sym.startswith(q_upper):
            score = 96.0
        elif name_lower.startswith(q_lower):
            score = 95.0
        elif q_lower in name_lower:
            score = 90.0
        else:
            s_name = float(fuzz.WRatio(q_lower, name_lower))
            s_sym = float(fuzz.WRatio(q_upper, base_sym))
            score = max(s_name, s_sym)

        if alias_scores and entry.symbol in alias_scores:
            score = max(score, alias_scores[entry.symbol])

        if score >= 72.0:
            scored.append((entry, round(min(score, 100.0), 1)))

    scored.sort(key=lambda item: (-item[1], item[0].name))
    return scored[:limit]
