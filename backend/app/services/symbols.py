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


# Universal non-NSE catalog: Indian indices, Crypto, Gold/Silver/Commodities, Global indices, Forex & top US stocks.
UNIVERSAL_ENTRIES: tuple[SymbolEntry, ...] = (
    # Indian Indices / Option Underlyings
    SymbolEntry(name="NIFTY 50", symbol="^NSEI", sector="India Index"),
    SymbolEntry(name="BANK NIFTY", symbol="^NSEBANK", sector="India Index"),
    SymbolEntry(name="FINNIFTY", symbol="NIFTY_FIN_SERVICE.NS", sector="India Index"),
    SymbolEntry(name="MIDCAP NIFTY", symbol="^NSEMDCP50", sector="India Index"),
    SymbolEntry(name="SENSEX", symbol="^BSESN", sector="India Index"),
    SymbolEntry(name="INDIA VIX", symbol="^INDIAVIX", sector="India Index"),
    # Crypto (Yahoo Finance -USD symbols support full history, OHLCV, technicals & news)
    SymbolEntry(name="Bitcoin (BTC)", symbol="BTC-USD", sector="Crypto"),
    SymbolEntry(name="Ethereum (ETH)", symbol="ETH-USD", sector="Crypto"),
    SymbolEntry(name="Solana (SOL)", symbol="SOL-USD", sector="Crypto"),
    SymbolEntry(name="BNB (Binance Coin)", symbol="BNB-USD", sector="Crypto"),
    SymbolEntry(name="XRP (Ripple)", symbol="XRP-USD", sector="Crypto"),
    SymbolEntry(name="Dogecoin (DOGE)", symbol="DOGE-USD", sector="Crypto"),
    SymbolEntry(name="Cardano (ADA)", symbol="ADA-USD", sector="Crypto"),
    SymbolEntry(name="Avalanche (AVAX)", symbol="AVAX-USD", sector="Crypto"),
    SymbolEntry(name="Polkadot (DOT)", symbol="DOT-USD", sector="Crypto"),
    SymbolEntry(name="Chainlink (LINK)", symbol="LINK-USD", sector="Crypto"),
    SymbolEntry(name="Litecoin (LTC)", symbol="LTC-USD", sector="Crypto"),
    SymbolEntry(name="Polygon (POL)", symbol="POL-USD", sector="Crypto"),
    # Commodities (Gold, Silver, Crude, Gas, Copper)
    SymbolEntry(name="Gold Futures (COMEX)", symbol="GC=F", sector="Commodity"),
    SymbolEntry(name="Silver Futures (COMEX)", symbol="SI=F", sector="Commodity"),
    SymbolEntry(name="Brent Crude Oil", symbol="BZ=F", sector="Commodity"),
    SymbolEntry(name="WTI Crude Oil", symbol="CL=F", sector="Commodity"),
    SymbolEntry(name="Natural Gas", symbol="NG=F", sector="Commodity"),
    SymbolEntry(name="Copper Futures", symbol="HG=F", sector="Commodity"),
    # Global Indices
    SymbolEntry(name="S&P 500", symbol="^GSPC", sector="Global Index"),
    SymbolEntry(name="NASDAQ Composite", symbol="^IXIC", sector="Global Index"),
    SymbolEntry(name="Dow Jones Industrial", symbol="^DJI", sector="Global Index"),
    SymbolEntry(name="Nikkei 225 (Japan)", symbol="^N225", sector="Global Index"),
    SymbolEntry(name="Hang Seng (Hong Kong)", symbol="^HSI", sector="Global Index"),
    SymbolEntry(name="FTSE 100 (UK)", symbol="^FTSE", sector="Global Index"),
    SymbolEntry(name="DAX (Germany)", symbol="^GDAXI", sector="Global Index"),
    # Forex
    SymbolEntry(name="USD / INR", symbol="INR=X", sector="Forex"),
    SymbolEntry(name="EUR / USD", symbol="EURUSD=X", sector="Forex"),
    SymbolEntry(name="GBP / USD", symbol="GBPUSD=X", sector="Forex"),
    SymbolEntry(name="USD / JPY", symbol="USDJPY=X", sector="Forex"),
    # Top Global Stocks (US NYSE/NASDAQ)
    SymbolEntry(name="Apple Inc.", symbol="AAPL", sector="Global Equity"),
    SymbolEntry(name="Microsoft Corp.", symbol="MSFT", sector="Global Equity"),
    SymbolEntry(name="NVIDIA Corp.", symbol="NVDA", sector="Global Equity"),
    SymbolEntry(name="Alphabet Inc. (Google)", symbol="GOOGL", sector="Global Equity"),
    SymbolEntry(name="Amazon.com Inc.", symbol="AMZN", sector="Global Equity"),
    SymbolEntry(name="Tesla Inc.", symbol="TSLA", sector="Global Equity"),
    SymbolEntry(name="Meta Platforms Inc.", symbol="META", sector="Global Equity"),
    SymbolEntry(name="Netflix Inc.", symbol="NFLX", sector="Global Equity"),
    SymbolEntry(name="AMD Inc.", symbol="AMD", sector="Global Equity"),
    SymbolEntry(name="JPMorgan Chase", symbol="JPM", sector="Global Equity"),
    SymbolEntry(name="Berkshire Hathaway", symbol="BRK-B", sector="Global Equity"),
    SymbolEntry(name="Oracle Corp.", symbol="ORCL", sector="Global Equity"),
    SymbolEntry(name="Intel Corp.", symbol="INTC", sector="Global Equity"),
    SymbolEntry(name="Broadcom Inc.", symbol="AVGO", sector="Global Equity"),
    SymbolEntry(name="Adobe Inc.", symbol="ADBE", sector="Global Equity"),
    SymbolEntry(name="Visa Inc.", symbol="V", sector="Global Equity"),
    SymbolEntry(name="Mastercard Inc.", symbol="MA", sector="Global Equity"),
    SymbolEntry(name="Coca-Cola Co.", symbol="KO", sector="Global Equity"),
    SymbolEntry(name="Walt Disney Co.", symbol="DIS", sector="Global Equity"),
    SymbolEntry(name="Taiwan Semiconductor (TSMC)", symbol="TSM", sector="Global Equity"),
)

# English, Hinglish & Hindi Devanagari aliases for universal search + voice
UNIVERSAL_ALIASES: dict[str, str] = {
    # Indian Indices
    "nifty": "^NSEI",
    "nifty 50": "^NSEI",
    "nifty50": "^NSEI",
    "निफ्टी": "^NSEI",
    "निफ्टी 50": "^NSEI",
    "banknifty": "^NSEBANK",
    "bank nifty": "^NSEBANK",
    "बैंक निफ्टी": "^NSEBANK",
    "बैंकनिफ्टी": "^NSEBANK",
    "finnifty": "NIFTY_FIN_SERVICE.NS",
    "fin nifty": "NIFTY_FIN_SERVICE.NS",
    "midcap nifty": "^NSEMDCP50",
    "midcpnifty": "^NSEMDCP50",
    "sensex": "^BSESN",
    "सेंसेक्स": "^BSESN",
    "india vix": "^INDIAVIX",
    "indiavix": "^INDIAVIX",
    # Crypto
    "bitcoin": "BTC-USD",
    "btc": "BTC-USD",
    "btcusdt": "BTC-USD",
    "btc-usd": "BTC-USD",
    "btcusd": "BTC-USD",
    "बिटकॉइन": "BTC-USD",
    "बिटकॉयन": "BTC-USD",
    "बीटीसी": "BTC-USD",
    "crypto": "BTC-USD",
    "क्रिप्टो": "BTC-USD",
    "ethereum": "ETH-USD",
    "eth": "ETH-USD",
    "ethusdt": "ETH-USD",
    "eth-usd": "ETH-USD",
    "ethusd": "ETH-USD",
    "इथेरियम": "ETH-USD",
    "एथेरियम": "ETH-USD",
    "solana": "SOL-USD",
    "sol": "SOL-USD",
    "solusdt": "SOL-USD",
    "सोलाना": "SOL-USD",
    "bnb": "BNB-USD",
    "bnbusdt": "BNB-USD",
    "binance coin": "BNB-USD",
    "xrp": "XRP-USD",
    "ripple": "XRP-USD",
    "xrpusdt": "XRP-USD",
    "doge": "DOGE-USD",
    "dogecoin": "DOGE-USD",
    "dogeusdt": "DOGE-USD",
    "cardano": "ADA-USD",
    "ada": "ADA-USD",
    "adausdt": "ADA-USD",
    "avalanche": "AVAX-USD",
    "avax": "AVAX-USD",
    "polkadot": "DOT-USD",
    "dot": "DOT-USD",
    "chainlink": "LINK-USD",
    "link": "LINK-USD",
    "litecoin": "LTC-USD",
    "ltc": "LTC-USD",
    "polygon": "POL-USD",
    "matic": "POL-USD",
    # Commodities
    "gold": "GC=F",
    "sona": "GC=F",
    "sone": "GC=F",
    "सोना": "GC=F",
    "सोने": "GC=F",
    "गोल्ड": "GC=F",
    "xauusd": "GC=F",
    "silver": "SI=F",
    "chandi": "SI=F",
    "चांदी": "SI=F",
    "चाँदी": "SI=F",
    "सिल्वर": "SI=F",
    "xagusd": "SI=F",
    "crude": "BZ=F",
    "crude oil": "BZ=F",
    "brent": "BZ=F",
    "brent crude": "BZ=F",
    "oil": "BZ=F",
    "kachcha tel": "BZ=F",
    "कच्चा तेल": "BZ=F",
    "क्रूड ऑयल": "BZ=F",
    "wti": "CL=F",
    "wti crude": "CL=F",
    "natural gas": "NG=F",
    "natgas": "NG=F",
    "copper": "HG=F",
    "तांबा": "HG=F",
    # Global Indices
    "s&p": "^GSPC",
    "s&p 500": "^GSPC",
    "s&p500": "^GSPC",
    "sp500": "^GSPC",
    "nasdaq": "^IXIC",
    "नैस्डैक": "^IXIC",
    "dow": "^DJI",
    "dow jones": "^DJI",
    "डाउ जोन्स": "^DJI",
    "nikkei": "^N225",
    "hang seng": "^HSI",
    "ftse": "^FTSE",
    "dax": "^GDAXI",
    # Forex
    "usdinr": "INR=X",
    "usd/inr": "INR=X",
    "usd inr": "INR=X",
    "dollar": "INR=X",
    "dollar rate": "INR=X",
    "डॉलर": "INR=X",
    "eurusd": "EURUSD=X",
    "eur/usd": "EURUSD=X",
    "gbpusd": "GBPUSD=X",
    "gbp/usd": "GBPUSD=X",
    "usdjpy": "USDJPY=X",
    # US Equities
    "apple": "AAPL",
    "एप्पल": "AAPL",
    "microsoft": "MSFT",
    "माइक्रोसॉफ्ट": "MSFT",
    "nvidia": "NVDA",
    "एनवीडिया": "NVDA",
    "google": "GOOGL",
    "alphabet": "GOOGL",
    "गूगल": "GOOGL",
    "amazon": "AMZN",
    "अमेज़न": "AMZN",
    "अमेजन": "AMZN",
    "tesla": "TSLA",
    "टेस्ला": "TSLA",
    "meta": "META",
    "facebook": "META",
    "netflix": "NFLX",
    "amd": "AMD",
    "jpmorgan": "JPM",
    "berkshire": "BRK-B",
    "oracle": "ORCL",
    "intel": "INTC",
    "broadcom": "AVGO",
    "adobe": "ADBE",
    "visa": "V",
    "mastercard": "MA",
    "coca cola": "KO",
    "disney": "DIS",
    "tsmc": "TSM",
}

GLOBAL_SYMBOL_SET = {e.symbol for e in UNIVERSAL_ENTRIES}


def is_global_asset(symbol: str) -> bool:
    s = symbol.strip().upper()
    if s in GLOBAL_SYMBOL_SET and not s.endswith((".NS", ".BO")):
        return True
    return (
        s.startswith("^")
        or s.endswith(("=F", "=X", "-USD", "-USDT", "USDT", "USDC"))
        or s in ("BRK-B",)
    )


def normalize_universal_symbol(symbol: str) -> str:
    """Resolve user-typed symbols across India, Crypto, Commodities, Forex, Global Indices & US Equities."""
    raw = symbol.strip()
    if not raw:
        return raw
    low = raw.lower()
    up = raw.upper()

    # Exact universal alias first (handles bitcoin, gold, sona, silver, apple, nifty, etc.)
    if low in UNIVERSAL_ALIASES:
        return UNIVERSAL_ALIASES[low]

    # Exact match inside universal catalog
    if up in GLOBAL_SYMBOL_SET:
        return up

    # Convert Binance-style BTCUSDT/ETHUSDT -> Yahoo BTC-USD/ETH-USD for full research
    if up.endswith("USDT") and len(up) > 4:
        return f"{up[:-4]}-USD"
    if up.endswith("USDC") and len(up) > 4:
        return f"{up[:-4]}-USD"

    # Keep Yahoo native symbols untouched (indices, futures, forex, crypto pairs)
    if up.startswith("^") or up.endswith(("=F", "=X", "-USD")) or up in ("BRK-B",):
        return up

    # Keep explicit exchange suffixes untouched
    if up.endswith((".NS", ".BO")):
        return up

    # Check exact Indian alias
    aliases = load_aliases()
    if low in aliases:
        return aliases[low]

    # Default legacy behavior for bare NSE tickers
    return f"{up}.NS"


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


@lru_cache(maxsize=1)
def universal_map() -> dict[str, SymbolEntry]:
    return {entry.symbol: entry for entry in UNIVERSAL_ENTRIES}


@lru_cache(maxsize=1)
def load_all_symbols() -> list[SymbolEntry]:
    return [*UNIVERSAL_ENTRIES, *load_symbols()]


@lru_cache(maxsize=1)
def load_all_aliases() -> dict[str, str]:
    merged = dict(load_aliases())
    merged.update(UNIVERSAL_ALIASES)
    return merged


def get_symbol_entry(symbol: str) -> SymbolEntry | None:
    sym = symbol.strip().upper()
    umap = universal_map()
    if sym in umap:
        return umap[sym]
    norm = normalize_universal_symbol(sym)
    if norm in umap:
        return umap[norm]
    if not sym.endswith((".NS", ".BO")):
        sym = f"{sym}.NS"
    return symbol_map().get(sym)


def search_symbols(query: str, limit: int = 10) -> tuple[list[tuple[SymbolEntry, float]], bool]:
    """Search Indian NSE/BSE stocks, Indices, Crypto, Gold/Silver/Commodities, Forex & Global US stocks.

    Returns (matches, clarify_needed).
    """
    q = query.strip()
    if not q:
        return [], False

    q_lower = q.lower()
    q_upper = q.upper()
    entries = load_all_symbols()
    by_sym: dict[str, SymbolEntry] = {**symbol_map(), **universal_map()}
    aliases = load_all_aliases()

    # 1. Exact alias hit (covers bitcoin, btc, gold, sona, silver, apple, nifty, etc.)
    if q_lower in aliases and aliases[q_lower] in by_sym:
        exact = by_sym[aliases[q_lower]]
        others = _fuzzy_rank(q, entries, exclude_symbol=exact.symbol, limit=limit - 1)
        return [(exact, 100.0), *others], False

    # 2. Exact universal/crypto pair hit (e.g. BTCUSDT -> BTC-USD)
    norm_u = normalize_universal_symbol(q_upper)
    if norm_u in by_sym:
        exact = by_sym[norm_u]
        others = _fuzzy_rank(q_upper, entries, exclude_symbol=exact.symbol, limit=limit - 1)
        return [(exact, 100.0), *others], False

    # 3. Exact Indian symbol hit (with or without .NS/.BO)
    q_base = q_upper.removesuffix(".NS").removesuffix(".BO")
    for candidate_sym in (q_upper, q_base, f"{q_base}.NS", f"{q_base}.BO"):
        if candidate_sym in by_sym:
            exact = by_sym[candidate_sym]
            others = _fuzzy_rank(q_base, entries, exclude_symbol=exact.symbol, limit=limit - 1)
            return [(exact, 100.0), *others], False

    # 4. Exact company/asset name hit (so "Bank of India" never gets flagged ambiguous by "Central Bank of India")
    roman_q = devanagari_to_roman(q).lower()
    for entry in entries:
        e_low = entry.name.lower()
        e_clean = e_low.removesuffix(" ltd.").removesuffix(" limited").strip()
        if q_lower in (e_low, e_clean) or roman_q in (e_low, e_clean):
            others = _fuzzy_rank(q, entries, exclude_symbol=entry.symbol, limit=limit - 1)
            return [(entry, 100.0), *others], False

    # 5. Alias fuzzy match (helpful for Hinglish/Hindi partial queries)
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
            if score >= 82.0:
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

        # Prevent 1-2 letter global tickers (V, MA, KO) from hijacking fuzzy queries like "market" or "value"
        if len(base_sym) <= 2 and q_upper != base_sym:
            s_name = float(fuzz.WRatio(q_lower, name_lower))
            if name_lower.startswith(q_lower):
                score = 95.0
            elif q_lower in name_lower:
                score = 90.0
            else:
                score = s_name
        elif base_sym.startswith(q_upper):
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
