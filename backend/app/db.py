from collections.abc import Generator
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit
from sqlalchemy import create_engine, inspect, text
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.core.config import get_settings


def normalize_database_url(raw_url: str) -> str:
    """Normalize Vercel/Supabase Postgres URLs for SQLAlchemy + psycopg2 compatibility."""
    url = raw_url.strip()
    if not url:
        return "sqlite:///./naradmuni.db"
    if url.startswith("postgres://"):
        url = "postgresql+psycopg2://" + url[len("postgres://") :]
    elif url.startswith("postgresql://"):
        # SQLAlchemy 2.1+ defaults `postgresql://` to psycopg v3; force psycopg2-binary explicitly.
        url = "postgresql+psycopg2://" + url[len("postgresql://") :]
    if not url.startswith("postgresql"):
        return url

    parts = urlsplit(url)
    # Strip Supabase's custom `supa` query hint which psycopg2 rejects as an unknown URI param.
    query_items = [(k, v) for k, v in parse_qsl(parts.query, keep_blank_values=True) if k != "supa"]
    host = (parts.hostname or "").lower()
    if (host.endswith(".supabase.co") or host.endswith(".supabase.com")) and not any(
        k == "sslmode" for k, _ in query_items
    ):
        query_items.append(("sslmode", "require"))

    return urlunsplit((parts.scheme, parts.netloc, parts.path, urlencode(query_items), parts.fragment))


settings = get_settings()
database_url = normalize_database_url(settings.database_url)

connect_args = (
    {"check_same_thread": False}
    if database_url.startswith("sqlite")
    else {}
)

engine = create_engine(
    database_url,
    connect_args=connect_args,
    pool_pre_ping=True,
)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


class Base(DeclarativeBase):
    pass


def get_db() -> Generator[Session, None, None]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def _ensure_users_role_column() -> None:
    inspector = inspect(engine)
    if "users" not in inspector.get_table_names():
        return
    cols = {c["name"] for c in inspector.get_columns("users")}
    if "role" in cols:
        return
    with engine.begin() as conn:
        if engine.dialect.name == "postgresql":
            conn.execute(
                text(
                    "ALTER TABLE users ADD COLUMN IF NOT EXISTS role VARCHAR(20) NOT NULL DEFAULT 'public'"
                )
            )
        else:
            conn.execute(
                text("ALTER TABLE users ADD COLUMN role VARCHAR(20) NOT NULL DEFAULT 'public'")
            )


RLS_TABLES: tuple[str, ...] = (
    "users",
    "voiceprints",
    "watchlist",
    "llm_usage",
    "feature_flags",
    "audit_logs",
    "drawings",
    "alerts_log",
    "backtest_jobs",
    "backtest_results",
    "ipo_records",
    "paper_wallets",
    "paper_wallet_archives",
    "paper_orders",
    "paper_positions",
    "paper_trades",
    "paper_journal_entries",
    "adm_pick_lists",
    "adm_picks",
    "adm_pick_results",
    "adm_news_items",
    "adm_news_tags",
    "adm_pattern_events",
    "adm_pattern_stats",
    "adm_eod_snapshots",
    "adm_journal",
    "adm_journal_reviews",
    "adm_alerts",
    "adm_alert_rules",
    "adm_job_runs",
    "adm_settings",
    "adm_audit_log",
)


def _enable_postgres_rls() -> None:
    """Enable Row-Level Security on ALL tables in Postgres `public` schema.

    Blocks unauthorized public PostgREST (anon/authenticated) access on Supabase while
    keeping the FastAPI backend (privileged `postgres` role with BYPASSRLS) unaffected.
    """
    if engine.dialect.name != "postgresql":
        return
    with engine.begin() as conn:
        for table_name in RLS_TABLES:
            conn.execute(text(f'ALTER TABLE IF EXISTS public."{table_name}" ENABLE ROW LEVEL SECURITY'))


def init_db() -> None:
    from app.core.security import hash_password
    from app.models import admin_dashboard, ipo, llm_usage, paper, terminal, user, voiceprint, watchlist  # noqa: F401
    from app.terminal.core.flags import seed_feature_flags

    Base.metadata.create_all(bind=engine)
    _ensure_users_role_column()
    _enable_postgres_rls()

    db = SessionLocal()
    try:
        seed_feature_flags(db)
        # Seed owner account (still public role; promote via `python -m app.scripts.make_admin <email>`)
        email = settings.owner_email.strip().lower()
        pw = settings.owner_initial_password.strip()
        if email and len(pw) >= 10:
            existing = db.query(user.User).filter(user.User.email == email).first()
            if existing is None:
                db.add(user.User(email=email, password_hash=hash_password(pw), role="public"))
                db.commit()
    finally:
        db.close()
