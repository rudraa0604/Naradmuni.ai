from typing import Any, Literal
from pydantic import BaseModel, Field

VoiceIntentType = Literal[
    "analyze_stock",
    "ask_followup",
    "global_market",
    "market_gainers",
    "market_losers",
    "market_signals",
    "open_watchlist",
    "unknown",
]


class ParsedVoiceIntent(BaseModel):
    intent: VoiceIntentType = "unknown"
    symbol_text: str | None = None
    timeframe: Literal["1M", "6M", "1Y", "5Y"] | None = None
    language: Literal["hi", "en"] = "en"
    is_question: bool = False


class VoiceCandidate(BaseModel):
    symbol: str
    name: str


class VoiceCommandResponse(BaseModel):
    verified: bool
    similarity: float | None = None
    transcript: str
    intent: VoiceIntentType
    language: Literal["hi", "en"] = "en"
    symbol: str | None = None
    clarify: bool = False
    candidates: list[VoiceCandidate] = Field(default_factory=list)
    spoken_summary: str
    redirect_to: str | None = None
    data: dict[str, Any] | None = None
    disclaimer: str = (
        "Educational signal, not investment advice. Markets carry risk. Invest at your own risk."
    )


class VoiceEnrollResponse(BaseModel):
    status: str
    samples_used: int
    embedding_dim: int
