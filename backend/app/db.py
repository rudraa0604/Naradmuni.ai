from collections.abc import Generator
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit
from sqlalchemy import create_engine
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


def init_db() -> None:
    from app.core.security import hash_password
    from app.models import llm_usage, user, voiceprint, watchlist  # noqa: F401

    Base.metadata.create_all(bind=engine)

    # Seed owner/admin account if OWNER_EMAIL + OWNER_INITIAL_PASSWORD are set in backend/.env
    email = settings.owner_email.strip().lower()
    pw = settings.owner_initial_password.strip()
    if email and len(pw) >= 10:
        db = SessionLocal()
        try:
            existing = db.query(user.User).filter(user.User.email == email).first()
            if existing is None:
                db.add(user.User(email=email, password_hash=hash_password(pw)))
                db.commit()
        finally:
            db.close()
