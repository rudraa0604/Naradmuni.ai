from __future__ import annotations

from typing import Any

from app.services.symbols import load_symbols

INDIA_INDICES: list[dict[str, str]] = [
    {"symbol": "^NSEI", "name": "NIFTY 50", "market": "IN", "exchange": "NSE", "asset_class": "index"},
    {"symbol": "^NSEBANK", "name": "BANK NIFTY", "market": "IN", "exchange": "NSE", "asset_class": "index"},
    {"symbol": "NIFTY_FIN_SERVICE.NS", "name": "FINNIFTY", "market": "IN", "exchange": "NSE", "asset_class": "index"},
    {"symbol": "^NSEMDCP50", "name": "MIDCAP NIFTY", "market": "IN", "exchange": "NSE", "asset_class": "index"},
    {"symbol": "^BSESN", "name": "SENSEX", "market": "IN", "exchange": "BSE", "asset_class": "index"},
    {"symbol": "^INDIAVIX", "name": "INDIA VIX", "market": "IN", "exchange": "NSE", "asset_class": "index"},
]

GLOBAL_INSTRUMENTS: list[dict[str, str]] = [
    {"symbol": "^GSPC", "name": "S&P 500", "market": "GLOBAL", "exchange": "INDEX", "asset_class": "index"},
    {"symbol": "^IXIC", "name": "NASDAQ Composite", "market": "GLOBAL", "exchange": "INDEX", "asset_class": "index"},
    {"symbol": "^DJI", "name": "Dow Jones Industrial Average", "market": "GLOBAL", "exchange": "INDEX", "asset_class": "index"},
    {"symbol": "^N225", "name": "Nikkei 225", "market": "GLOBAL", "exchange": "INDEX", "asset_class": "index"},
    {"symbol": "^HSI", "name": "Hang Seng", "market": "GLOBAL", "exchange": "INDEX", "asset_class": "index"},
    {"symbol": "AAPL", "name": "Apple Inc.", "market": "GLOBAL", "exchange": "NASDAQ", "asset_class": "equity"},
    {"symbol": "MSFT", "name": "Microsoft Corp.", "market": "GLOBAL", "exchange": "NASDAQ", "asset_class": "equity"},
    {"symbol": "NVDA", "name": "NVIDIA Corp.", "market": "GLOBAL", "exchange": "NASDAQ", "asset_class": "equity"},
    {"symbol": "GOOGL", "name": "Alphabet Inc.", "market": "GLOBAL", "exchange": "NASDAQ", "asset_class": "equity"},
    {"symbol": "AMZN", "name": "Amazon.com Inc.", "market": "GLOBAL", "exchange": "NASDAQ", "asset_class": "equity"},
    {"symbol": "TSLA", "name": "Tesla Inc.", "market": "GLOBAL", "exchange": "NASDAQ", "asset_class": "equity"},
    {"symbol": "META", "name": "Meta Platforms Inc.", "market": "GLOBAL", "exchange": "NASDAQ", "asset_class": "equity"},
    {"symbol": "GC=F", "name": "Gold Futures", "market": "GLOBAL", "exchange": "COMEX", "asset_class": "commodity"},
    {"symbol": "SI=F", "name": "Silver Futures", "market": "GLOBAL", "exchange": "COMEX", "asset_class": "commodity"},
    {"symbol": "BZ=F", "name": "Brent Crude Oil", "market": "GLOBAL", "exchange": "ICE", "asset_class": "commodity"},
    {"symbol": "INR=X", "name": "USD / INR", "market": "GLOBAL", "exchange": "FOREX", "asset_class": "forex"},
    {"symbol": "EURUSD=X", "name": "EUR / USD", "market": "GLOBAL", "exchange": "FOREX", "asset_class": "forex"},
]

CRYPTO_INSTRUMENTS: list[dict[str, str]] = [
    {"symbol": "BTCUSDT", "name": "Bitcoin / USDT", "market": "CRYPTO", "exchange": "BINANCE", "asset_class": "crypto"},
    {"symbol": "ETHUSDT", "name": "Ethereum / USDT", "market": "CRYPTO", "exchange": "BINANCE", "asset_class": "crypto"},
    {"symbol": "SOLUSDT", "name": "Solana / USDT", "market": "CRYPTO", "exchange": "BINANCE", "asset_class": "crypto"},
    {"symbol": "BNBUSDT", "name": "BNB / USDT", "market": "CRYPTO", "exchange": "BINANCE", "asset_class": "crypto"},
    {"symbol": "XRPUSDT", "name": "XRP / USDT", "market": "CRYPTO", "exchange": "BINANCE", "asset_class": "crypto"},
    {"symbol": "ADAUSDT", "name": "Cardano / USDT", "market": "CRYPTO", "exchange": "BINANCE", "asset_class": "crypto"},
    {"symbol": "DOGEUSDT", "name": "Dogecoin / USDT", "market": "CRYPTO", "exchange": "BINANCE", "asset_class": "crypto"},
    {"symbol": "AVAXUSDT", "name": "Avalanche / USDT", "market": "CRYPTO", "exchange": "BINANCE", "asset_class": "crypto"},
    {"symbol": "DOTUSDT", "name": "Polkadot / USDT", "market": "CRYPTO", "exchange": "BINANCE", "asset_class": "crypto"},
    {"symbol": "LINKUSDT", "name": "Chainlink / USDT", "market": "CRYPTO", "exchange": "BINANCE", "asset_class": "crypto"},
    {"symbol": "LTCUSDT", "name": "Litecoin / USDT", "market": "CRYPTO", "exchange": "BINANCE", "asset_class": "crypto"},
]


def _india_stocks() -> list[dict[str, str]]:
    out: list[dict[str, str]] = []
    for entry in load_symbols():
        out.append(
            {
                "symbol": entry.symbol,
                "name": entry.name,
                "market": "IN",
                "exchange": "BSE" if entry.symbol.endswith(".BO") else "NSE",
                "asset_class": "equity",
                "sector": entry.sector,
            }
        )
    return out


def search_instruments(
    query: str,
    market: str | None = None,
    limit: int = 20,
) -> list[dict[str, Any]]:
    q = query.strip().lower()
    mkt = market.upper() if market else None

    pool: list[dict[str, str]] = []
    if mkt in (None, "IN"):
        pool.extend(INDIA_INDICES)
        pool.extend(_india_stocks())
    if mkt in (None, "GLOBAL"):
        pool.extend(GLOBAL_INSTRUMENTS)
    if mkt in (None, "CRYPTO"):
        pool.extend(CRYPTO_INSTRUMENTS)

    if not q:
        return pool[:limit]

    starts_sym: list[dict[str, str]] = []
    starts_name: list[dict[str, str]] = []
    contains: list[dict[str, str]] = []
    for item in pool:
        sym_l = item["symbol"].lower()
        name_l = item["name"].lower()
        if sym_l.startswith(q):
            starts_sym.append(item)
        elif name_l.startswith(q):
            starts_name.append(item)
        elif q in sym_l or q in name_l:
            contains.append(item)
    return (starts_sym + starts_name + contains)[:limit]
