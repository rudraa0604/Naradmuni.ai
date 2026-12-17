from collections.abc import Generator
from sqlalchemy import create_engine
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.core.config import get_settings

settings = get_settings()

connect_args = (
    {"check_same_thread": False}
    if settings.database_url.startswith("sqlite")
    else {}
)

engine = create_engine(
    settings.database_url,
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
