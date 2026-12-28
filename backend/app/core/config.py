from functools import lru_cache
import json
from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

DEFAULT_LLM_ROUTES: dict[str, list[str]] = {
    "verdict": ["gemini", "cerebras", "groq", "openrouter", "cloudflare", "nvidia", "rules"],
    "voice_intent": ["groq", "cerebras", "gemini", "rules"],
    "news_summary": ["gemini", "groq", "cerebras", "rules"],
    "explain_simple": ["groq", "gemini", "rules"],
    "ask_stock": ["groq", "cerebras", "gemini", "rules"],
    "morning_brief": ["gemini", "groq", "cerebras", "rules"],
}


def parse_csv_list(raw: str) -> list[str]:
    return [item.strip() for item in raw.split(",") if item.strip()]


class Settings(BaseSettings):
    """Application settings loaded from environment variables."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    env: str = Field(default="development", alias="ENV")
    enable_scheduler: bool = Field(default=False, alias="ENABLE_SCHEDULER")
    terminal_enabled: bool = Field(default=True, alias="TERMINAL_ENABLED")
    admin_allowed_origins: str = Field(default="http://localhost:3000", alias="ADMIN_ALLOWED_ORIGINS")

    # Admin Dashboard (owner-only, strictly namespaced ADM_*)
    adm_dashboard_enabled: bool = Field(default=True, alias="ADM_DASHBOARD_ENABLED")
    adm_cron_secret: str = Field(default="", alias="ADM_CRON_SECRET")
    adm_lock_time_ist: str = Field(default="08:30", alias="ADM_LOCK_TIME_IST")
    adm_min_liquidity_cr: float = Field(default=5.0, alias="ADM_MIN_LIQUIDITY_CR")
    adm_default_score_threshold: int = Field(default=70, alias="ADM_DEFAULT_SCORE_THRESHOLD")
    adm_max_candidates_per_side: int = Field(default=10, alias="ADM_MAX_CANDIDATES_PER_SIDE")
    adm_risk_pct: float = Field(default=1.0, alias="ADM_RISK_PCT")
    adm_max_open_positions: int = Field(default=5, alias="ADM_MAX_OPEN_POSITIONS")
    adm_news_retention_days: int = Field(default=180, alias="ADM_NEWS_RETENTION_DAYS")
    finnhub_api_key: str = Field(default="", alias="FINNHUB_API_KEY")
    twelvedata_api_key: str = Field(default="", alias="TWELVEDATA_API_KEY")
    alphavantage_api_key: str = Field(default="", alias="ALPHAVANTAGE_API_KEY")
    coingecko_api_key: str = Field(default="", alias="COINGECKO_API_KEY")

    # Paper Trading (virtual money only — NEVER places real orders)
    paper_public_live_in: bool = Field(default=False, alias="PAPER_PUBLIC_LIVE_IN")
    paper_stale_max_seconds: int = Field(default=60, alias="PAPER_STALE_MAX_SECONDS")
    paper_default_inr: float = Field(default=1_000_000.0, alias="PAPER_DEFAULT_INR")
    paper_default_usdt: float = Field(default=10_000.0, alias="PAPER_DEFAULT_USDT")
    paper_slippage_pct: float = Field(default=0.0005, alias="PAPER_SLIPPAGE_PCT")
    paper_brokerage_flat: float = Field(default=20.0, alias="PAPER_BROKERAGE_FLAT")
    paper_stt_sell_pct: float = Field(default=0.001, alias="PAPER_STT_SELL_PCT")
    paper_exchange_pct: float = Field(default=0.0000345, alias="PAPER_EXCHANGE_PCT")
    paper_gst_pct: float = Field(default=0.18, alias="PAPER_GST_PCT")
    paper_stamp_buy_pct: float = Field(default=0.00015, alias="PAPER_STAMP_BUY_PCT")
    paper_sebi_pct: float = Field(default=0.000001, alias="PAPER_SEBI_PCT")

    # Owner-only Indian Broker Market Data (read-only — NO order endpoints called)
    upstox_api_key: str = Field(default="", alias="UPSTOX_API_KEY")
    upstox_access_token: str = Field(default="", alias="UPSTOX_ACCESS_TOKEN")
    angelone_api_key: str = Field(default="", alias="ANGELONE_API_KEY")
    angelone_client_id: str = Field(default="", alias="ANGELONE_CLIENT_ID")
    angelone_pin: str = Field(default="", alias="ANGELONE_PIN")
    angelone_totp_secret: str = Field(default="", alias="ANGELONE_TOTP_SECRET")
    fyers_app_id: str = Field(default="", alias="FYERS_APP_ID")
    fyers_access_token: str = Field(default="", alias="FYERS_ACCESS_TOKEN")
    database_url: str = Field(default="sqlite:///./naradmuni.db", alias="DATABASE_URL")
    jwt_secret: str = Field(
        default="change-me-long-random-secret-key-min-32-chars", alias="JWT_SECRET"
    )
    jwt_expire_minutes: int = Field(default=120, alias="JWT_EXPIRE_MINUTES")
    allowed_origins: str = Field(default="http://localhost:3000", alias="ALLOWED_ORIGINS")
    login_rate_limit: str = Field(default="5/minute", alias="LOGIN_RATE_LIMIT")
    register_rate_limit: str = Field(default="3/minute", alias="REGISTER_RATE_LIMIT")
    lockout_minutes: int = Field(default=15, alias="LOCKOUT_MINUTES")
    voice_match_threshold: float = Field(default=0.60, alias="VOICE_MATCH_THRESHOLD")
    whisper_model: str = Field(default="base", alias="WHISPER_MODEL")
    owner_email: str = Field(default="", alias="OWNER_EMAIL")
    owner_initial_password: str = Field(default="", alias="OWNER_INITIAL_PASSWORD")

    # Free-first LLM configuration & smart task routing
    llm_providers: str = Field(
        default="gemini,cerebras,groq,openrouter,cloudflare,nvidia,mistral,huggingface,rules",
        alias="LLM_PROVIDERS",
    )
    llm_routes: str = Field(default="", alias="LLM_ROUTES")
    llm_daily_soft_limit: int = Field(default=200, alias="LLM_DAILY_SOFT_LIMIT")
    llm_rpm_limit: int = Field(default=20, alias="LLM_RPM_LIMIT")
    llm_crosscheck: bool = Field(default=False, alias="LLM_CROSSCHECK")

    # 8 free LLM providers (never hardcode model names; read from env)
    gemini_api_key: str = Field(default="", alias="GEMINI_API_KEY")
    gemini_model: str = Field(default="", alias="GEMINI_MODEL")

    groq_api_key: str = Field(default="", alias="GROQ_API_KEY")
    groq_model: str = Field(default="", alias="GROQ_MODEL")

    cerebras_api_key: str = Field(default="", alias="CEREBRAS_API_KEY")
    cerebras_model: str = Field(default="", alias="CEREBRAS_MODEL")

    openrouter_api_key: str = Field(default="", alias="OPENROUTER_API_KEY")
    openrouter_model: str = Field(default="", alias="OPENROUTER_MODEL")

    cloudflare_account_id: str = Field(default="", alias="CLOUDFLARE_ACCOUNT_ID")
    cloudflare_api_token: str = Field(default="", alias="CLOUDFLARE_API_TOKEN")
    cloudflare_model: str = Field(default="", alias="CLOUDFLARE_MODEL")

    nvidia_api_key: str = Field(default="", alias="NVIDIA_API_KEY")
    nvidia_model: str = Field(default="", alias="NVIDIA_MODEL")

    mistral_api_key: str = Field(default="", alias="MISTRAL_API_KEY")
    mistral_model: str = Field(default="", alias="MISTRAL_MODEL")
    mistral_allowed: bool = Field(default=False, alias="MISTRAL_ALLOWED")

    hf_api_key: str = Field(default="", alias="HF_API_KEY")
    hf_model: str = Field(default="", alias="HF_MODEL")

    @property
    def cors_origins(self) -> list[str]:
        return parse_csv_list(self.allowed_origins)

    @property
    def admin_origins(self) -> list[str]:
        origins = set(parse_csv_list(self.admin_allowed_origins))
        origins.update(parse_csv_list(self.allowed_origins))
        return sorted(origins)

    @property
    def provider_order(self) -> list[str]:
        return [p.lower() for p in parse_csv_list(self.llm_providers)]

    @property
    def routes_map(self) -> dict[str, list[str]]:
        if not self.llm_routes.strip():
            return dict(DEFAULT_LLM_ROUTES)
        try:
            parsed = json.loads(self.llm_routes)
            if isinstance(parsed, dict):
                merged = dict(DEFAULT_LLM_ROUTES)
                for k, v in parsed.items():
                    if isinstance(v, list):
                        merged[str(k)] = [str(p).strip().lower() for p in v if str(p).strip()]
                return merged
        except Exception:
            pass
        return dict(DEFAULT_LLM_ROUTES)

    def get_route_for_task(self, task: str) -> list[str]:
        return self.routes_map.get(task, self.provider_order)

    @property
    def is_production(self) -> bool:
        return self.env.lower() == "production"


@lru_cache
def get_settings() -> Settings:
    return Settings()
