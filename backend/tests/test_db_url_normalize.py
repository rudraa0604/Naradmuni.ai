from app.db import normalize_database_url


def test_normalize_sqlite_unchanged() -> None:
    assert normalize_database_url("sqlite:///./naradmuni.db") == "sqlite:///./naradmuni.db"
    assert normalize_database_url("") == "sqlite:///./naradmuni.db"


def test_normalize_supabase_postgres_scheme_and_supa_param() -> None:
    raw = (
        "postgres://postgres.demo:Pass123@aws-0-ap-south-1.pooler.supabase.com:6543/"
        "postgres?sslmode=require&supa=base-pooler.x"
    )
    normalized = normalize_database_url(raw)
    assert normalized.startswith("postgresql+psycopg2://")
    assert "supa=" not in normalized
    assert "sslmode=require" in normalized
    assert "postgres.demo:Pass123@" in normalized


def test_normalize_supabase_adds_sslmode_when_missing() -> None:
    raw = "postgresql://postgres.demo:Pass123@aws-0-ap-south-1.pooler.supabase.com:5432/postgres"
    normalized = normalize_database_url(raw)
    assert normalized == (
        "postgresql+psycopg2://postgres.demo:Pass123@aws-0-ap-south-1.pooler.supabase.com:5432/"
        "postgres?sslmode=require"
    )
