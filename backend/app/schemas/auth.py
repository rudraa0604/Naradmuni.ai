from datetime import datetime
import re
from pydantic import BaseModel, Field, field_validator

from app.schemas.stocks import validate_symbol_str

EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


class RegisterRequest(BaseModel):
    email: str = Field(min_length=5, max_length=255)
    password: str = Field(min_length=10, max_length=128)
    accepted_terms: bool

    @field_validator("email")
    @classmethod
    def _validate_email(cls, v: str) -> str:
        cleaned = v.strip().lower()
        if not EMAIL_RE.match(cleaned):
            raise ValueError("Invalid email format.")
        return cleaned

    @field_validator("password")
    @classmethod
    def _validate_password(cls, v: str) -> str:
        if len(v) < 10:
            raise ValueError("Password must be at least 10 characters.")
        if not any(ch.isalpha() for ch in v) or not any(ch.isdigit() for ch in v):
            raise ValueError("Password must include at least one letter and one number.")
        return v

    @field_validator("accepted_terms")
    @classmethod
    def _validate_terms(cls, v: bool) -> bool:
        if not v:
            raise ValueError("You must accept the Terms & Conditions.")
        return v


class LoginRequest(BaseModel):
    email: str = Field(min_length=5, max_length=255)
    password: str = Field(min_length=1, max_length=128)

    @field_validator("email")
    @classmethod
    def _normalize_email(cls, v: str) -> str:
        cleaned = v.strip().lower()
        if not EMAIL_RE.match(cleaned):
            raise ValueError("Invalid email format.")
        return cleaned


class ChangePasswordRequest(BaseModel):
    current_password: str = Field(min_length=1, max_length=128)
    new_password: str = Field(min_length=10, max_length=128)

    @field_validator("new_password")
    @classmethod
    def _validate_new_pw(cls, v: str) -> str:
        if len(v) < 10:
            raise ValueError("Password must be at least 10 characters.")
        if not any(ch.isalpha() for ch in v) or not any(ch.isdigit() for ch in v):
            raise ValueError("Password must include at least one letter and one number.")
        return v


class UserResponse(BaseModel):
    id: int
    email: str
    created_at: datetime
    has_voiceprint: bool = False


class WatchlistAddRequest(BaseModel):
    symbol: str = Field(min_length=1, max_length=20)

    @field_validator("symbol")
    @classmethod
    def _check_symbol(cls, v: str) -> str:
        return validate_symbol_str(v)


class WatchlistItemResponse(BaseModel):
    id: int
    symbol: str
    name: str
    sector: str
    added_at: datetime
