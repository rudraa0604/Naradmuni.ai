from __future__ import annotations

from collections import deque
from dataclasses import dataclass, field
from datetime import datetime, timezone
import re
import threading
import time
from typing import Any

_SECRET_PARAM_RE = re.compile(r"([?&](?:apikey|api_key|token|key)=)[^&\s'\"]+", re.IGNORECASE)


def redact_secrets(text: str) -> str:
    """Strip API keys/tokens from error messages and URLs before logging or returning."""
    return _SECRET_PARAM_RE.sub(r"\1REDACTED", str(text))


class RateLimitExceededError(RuntimeError):
    """Raised when a provider exceeds its configured per-minute or daily request budget."""


@dataclass
class ProviderBudget:
    per_minute: int
    per_day: int | None = None
    _minute_hits: deque[float] = field(default_factory=deque)
    _day_key: str = ""
    _day_hits: int = 0

    def _roll_day(self) -> None:
        today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
        if self._day_key != today:
            self._day_key = today
            self._day_hits = 0

    def _prune_minute(self, now_mono: float) -> None:
        cutoff = now_mono - 60.0
        while self._minute_hits and self._minute_hits[0] <= cutoff:
            self._minute_hits.popleft()

    def allow(self, now_mono: float | None = None) -> bool:
        now = time.monotonic() if now_mono is None else now_mono
        self._roll_day()
        self._prune_minute(now)
        if len(self._minute_hits) >= self.per_minute:
            return False
        if self.per_day is not None and self._day_hits >= self.per_day:
            return False
        return True

    def consume(self, now_mono: float | None = None) -> None:
        now = time.monotonic() if now_mono is None else now_mono
        if not self.allow(now):
            raise RateLimitExceededError("Provider rate limit or daily budget exceeded.")
        self._minute_hits.append(now)
        self._day_hits += 1

    def snapshot(self) -> dict[str, Any]:
        now = time.monotonic()
        self._roll_day()
        self._prune_minute(now)
        return {
            "per_minute_limit": self.per_minute,
            "minute_used": len(self._minute_hits),
            "per_day_limit": self.per_day,
            "day_used": self._day_hits,
        }


@dataclass
class ProviderRuntimeState:
    name: str
    budget: ProviderBudget
    fail_threshold: int = 3
    cooldown_seconds: int = 120
    fail_streak: int = 0
    total_failures: int = 0
    total_successes: int = 0
    circuit_open_until: float = 0.0
    last_success_at: str | None = None
    last_failure_at: str | None = None
    last_error: str | None = None

    def is_circuit_open(self, now_mono: float | None = None) -> bool:
        now = time.monotonic() if now_mono is None else now_mono
        return self.circuit_open_until > now

    def cooldown_remaining(self, now_mono: float | None = None) -> int:
        now = time.monotonic() if now_mono is None else now_mono
        if self.circuit_open_until <= now:
            return 0
        return int(round(self.circuit_open_until - now))

    def record_success(self) -> None:
        self.fail_streak = 0
        self.circuit_open_until = 0.0
        self.total_successes += 1
        self.last_success_at = datetime.now(timezone.utc).isoformat(timespec="seconds")
        self.last_error = None

    def record_failure(self, err: str) -> None:
        self.fail_streak += 1
        self.total_failures += 1
        self.last_failure_at = datetime.now(timezone.utc).isoformat(timespec="seconds")
        self.last_error = redact_secrets(err)[:240]
        if self.fail_streak >= self.fail_threshold:
            self.circuit_open_until = time.monotonic() + self.cooldown_seconds

    def status_snapshot(self, *, enabled: bool = True, configured: bool = True) -> dict[str, Any]:
        cd = self.cooldown_remaining()
        if not enabled:
            state = "disabled"
        elif not configured:
            state = "skipped"
        elif cd > 0:
            state = "down"
        elif not self.budget.allow():
            state = "limited"
        else:
            state = "up"
        return {
            "name": self.name,
            "status": state,
            "enabled": enabled,
            "configured": configured,
            "fail_streak": self.fail_streak,
            "total_successes": self.total_successes,
            "total_failures": self.total_failures,
            "circuit_open_seconds_remaining": cd,
            "last_success_at": self.last_success_at,
            "last_failure_at": self.last_failure_at,
            "last_error": self.last_error,
            "budget": self.budget.snapshot(),
        }


class LastGoodCache:
    """Thread-safe in-memory cache keeping last-good payloads with age."""

    def __init__(self, max_items: int = 256) -> None:
        self._max_items = max_items
        self._lock = threading.RLock()
        self._data: dict[str, tuple[float, Any]] = {}

    def set(self, key: str, value: Any) -> None:
        with self._lock:
            if len(self._data) >= self._max_items and key not in self._data:
                oldest_key = min(self._data, key=lambda k: self._data[k][0])
                self._data.pop(oldest_key, None)
            self._data[key] = (time.time(), value)

    def get(self, key: str, max_age_seconds: int | None = None) -> tuple[Any, int] | None:
        with self._lock:
            entry = self._data.get(key)
            if entry is None:
                return None
            saved_at, value = entry
            age = max(0, int(time.time() - saved_at))
            if max_age_seconds is not None and age > max_age_seconds:
                return None
            return value, age
