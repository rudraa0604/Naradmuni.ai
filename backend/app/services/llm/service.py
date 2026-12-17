from __future__ import annotations

import asyncio
from collections import deque
from collections.abc import Callable
from datetime import datetime, timedelta, timezone
import json
import logging
import threading
import time
from typing import Any

from pydantic import BaseModel

from app.core.config import Settings, get_settings
from app.services.llm.openai_compat import ProviderError, ProviderRateLimitError
from app.services.llm.providers import (
    build_openai_compat_provider,
    call_gemini,
    get_provider_keys,
    is_provider_configured,
)

logger = logging.getLogger("naradmuni.llm")
IST = timezone(timedelta(hours=5, minutes=30))

ALL_PROVIDERS = [
    "gemini",
    "groq",
    "cerebras",
    "openrouter",
    "cloudflare",
    "nvidia",
    "mistral",
    "huggingface",
    "rules",
]

CIRCUIT_FAIL_THRESHOLD = 3
CIRCUIT_COOLDOWN_SECONDS = 600  # 10 minutes

_state_lock = threading.RLock()
_counter_date: str = ""
_daily_counts: dict[str, int] = {p: 0 for p in ALL_PROVIDERS}
_daily_failures: dict[str, int] = {p: 0 for p in ALL_PROVIDERS}
_key_cursor: dict[str, int] = {p: 0 for p in ALL_PROVIDERS}
_rpm_windows: dict[str, deque[float]] = {p: deque() for p in ALL_PROVIDERS}
_consecutive_failures: dict[str, int] = {p: 0 for p in ALL_PROVIDERS}
_circuit_open_until: dict[str, float] = {}
_last_success_at: dict[str, str] = {}
_last_failure_at: dict[str, str] = {}
_last_provider: str = "none"
_last_call_at: str | None = None


def _today_ist() -> str:
    return datetime.now(IST).strftime("%Y-%m-%d")


def _roll_day_if_needed() -> None:
    global _counter_date
    today = _today_ist()
    if _counter_date != today:
        _counter_date = today
        for p in ALL_PROVIDERS:
            _daily_counts[p] = 0
            _daily_failures[p] = 0


def reset_llm_state() -> None:
    global _last_provider, _last_call_at, _counter_date
    with _state_lock:
        _counter_date = _today_ist()
        for p in ALL_PROVIDERS:
            _daily_counts[p] = 0
            _daily_failures[p] = 0
            _key_cursor[p] = 0
            _rpm_windows[p].clear()
            _consecutive_failures[p] = 0
        _circuit_open_until.clear()
        _last_success_at.clear()
        _last_failure_at.clear()
        _last_provider = "none"
        _last_call_at = None


def _persist_usage_db(provider: str, *, success: bool) -> None:
    """Persist daily provider counts into SQLite/Postgres without breaking offline callers."""
    try:
        from app.db import SessionLocal
        from app.models.llm_usage import LLMUsage

        today = _today_ist()
        now_utc = datetime.now(timezone.utc)
        db = SessionLocal()
        try:
            row = (
                db.query(LLMUsage)
                .filter(LLMUsage.usage_date == today, LLMUsage.provider == provider)
                .first()
            )
            if row is None:
                row = LLMUsage(usage_date=today, provider=provider, success_count=0, failure_count=0)
                db.add(row)
            if success:
                row.success_count += 1
                row.last_success_at = now_utc
            else:
                row.failure_count += 1
                row.last_failure_at = now_utc
            db.commit()
        finally:
            db.close()
    except Exception:
        pass


def _next_rotated_key(provider: str, settings: Settings) -> str:
    keys = get_provider_keys(provider, settings)
    if not keys:
        return ""
    with _state_lock:
        idx = _key_cursor.get(provider, 0) % len(keys)
        _key_cursor[provider] = idx + 1
        return keys[idx]


def _check_and_record_rpm(provider: str, rpm_limit: int) -> bool:
    if rpm_limit <= 0:
        return True
    now_ts = time.monotonic()
    with _state_lock:
        win = _rpm_windows[provider]
        while win and (now_ts - win[0]) > 60.0:
            win.popleft()
        if len(win) >= rpm_limit:
            return False
        win.append(now_ts)
        return True


def _is_circuit_open(provider: str) -> bool:
    now_ts = time.monotonic()
    with _state_lock:
        until = _circuit_open_until.get(provider)
        if until is None:
            return False
        if now_ts >= until:
            del _circuit_open_until[provider]
            _consecutive_failures[provider] = 0
            return False
        return True


def _record_success(provider: str) -> None:
    global _last_provider, _last_call_at
    ts = datetime.now(IST).isoformat(timespec="seconds")
    with _state_lock:
        _roll_day_if_needed()
        _daily_counts[provider] = _daily_counts.get(provider, 0) + 1
        _consecutive_failures[provider] = 0
        _circuit_open_until.pop(provider, None)
        _last_success_at[provider] = ts
        _last_provider = provider
        _last_call_at = ts
    _persist_usage_db(provider, success=True)


def _record_failure(provider: str) -> None:
    ts = datetime.now(IST).isoformat(timespec="seconds")
    with _state_lock:
        _roll_day_if_needed()
        _daily_failures[provider] = _daily_failures.get(provider, 0) + 1
        _last_failure_at[provider] = ts
        fails = _consecutive_failures.get(provider, 0) + 1
        _consecutive_failures[provider] = fails
        if fails >= CIRCUIT_FAIL_THRESHOLD:
            _circuit_open_until[provider] = time.monotonic() + CIRCUIT_COOLDOWN_SECONDS
            logger.warning("Circuit breaker opened for %s (10m cooldown)", provider)
    _persist_usage_db(provider, success=False)


def get_llm_health() -> dict[str, Any]:
    settings = get_settings()
    with _state_lock:
        _roll_day_if_needed()
        counts = dict(_daily_counts)
        failures = dict(_daily_failures)
        last_ok = dict(_last_success_at)
        last_err = dict(_last_failure_at)
        last_prov = _last_provider
        last_ts = _last_call_at
        now_m = time.monotonic()
        open_circuits = {p: round(max(0.0, u - now_m), 1) for p, u in _circuit_open_until.items() if u > now_m}

    providers_status = {}
    for p in ALL_PROVIDERS:
        providers_status[p] = {
            "configured": is_provider_configured(p, settings, public_data_only=True),
            "key_count": len(get_provider_keys(p, settings)) if p != "rules" else 0,
            "calls_today": counts.get(p, 0),
            "failures_today": failures.get(p, 0),
            "soft_limit": settings.llm_daily_soft_limit if p != "rules" else None,
            "circuit_open_seconds_remaining": open_circuits.get(p, 0.0),
            "last_success_at": last_ok.get(p),
            "last_failure_at": last_err.get(p),
        }

    return {
        "provider_order": settings.provider_order,
        "routes": settings.routes_map,
        "daily_soft_limit": settings.llm_daily_soft_limit,
        "rpm_limit": settings.llm_rpm_limit,
        "crosscheck_enabled": settings.llm_crosscheck,
        "last_provider_used": last_prov,
        "last_call_at": last_ts,
        "providers": providers_status,
    }


def _validate_against_schema(
    raw_json: str,
    schema: type[BaseModel] | None,
    validator: Callable[[dict[str, Any]], bool] | None,
) -> dict[str, Any]:
    parsed = json.loads(raw_json)
    if not isinstance(parsed, dict):
        raise ValueError("LLM output must be a JSON object")
    if schema is not None:
        model_obj = schema.model_validate(parsed)
        parsed = model_obj.model_dump()
    if validator is not None and not validator(parsed):
        raise ValueError("LLM output failed domain validation/guardrails")
    return parsed


async def _invoke_provider(provider: str, settings: Settings, system: str, user: str) -> str:
    key = _next_rotated_key(provider, settings)
    if provider == "gemini":
        return await call_gemini(
            api_key=key,
            model=settings.gemini_model,
            system=system,
            user=user,
        )
    compat = build_openai_compat_provider(provider, settings)
    if compat is None:
        raise ProviderError(f"Provider {provider} is not configured")
    return await compat.complete_json(api_key=key, system=system, user=user)


async def generate_json_with_meta(
    system: str,
    user: str,
    schema: type[BaseModel] | None = None,
    *,
    task: str = "verdict",
    public_data_only: bool = True,
    exclude_providers: set[str] | None = None,
    validator: Callable[[dict[str, Any]], bool] | None = None,
    rules_fallback: Callable[[], dict[str, Any]] | None = None,
) -> tuple[dict[str, Any], str]:
    """Generate validated JSON via smart task routing, returning (result_dict, provider_used)."""
    settings = get_settings()
    route = settings.get_route_for_task(task)
    if "rules" not in route:
        route = [*route, "rules"]

    for provider in route:
        if exclude_providers and provider in exclude_providers:
            continue
        if provider == "rules":
            _record_success("rules")
            return (rules_fallback() if rules_fallback is not None else {}), "rules"

        if not is_provider_configured(provider, settings, public_data_only=public_data_only):
            continue
        if _is_circuit_open(provider):
            continue

        with _state_lock:
            _roll_day_if_needed()
            if _daily_counts.get(provider, 0) >= settings.llm_daily_soft_limit:
                continue

        if not _check_and_record_rpm(provider, settings.llm_rpm_limit):
            logger.info("RPM limit reached for %s; routing to next provider", provider)
            continue

        schema_retried = False
        rate_attempt = 0
        prompt_user = user

        while rate_attempt < 2:
            try:
                raw = await _invoke_provider(provider, settings, system, prompt_user)
                result = _validate_against_schema(raw, schema, validator)
                _record_success(provider)
                return result, provider

            except ProviderRateLimitError as exc:
                rate_attempt += 1
                _record_failure(provider)
                logger.warning("Provider %s 429 (%s/2): %s", provider, rate_attempt, exc)
                if rate_attempt < 2:
                    await asyncio.sleep(0.5 * (2 ** (rate_attempt - 1)))
                else:
                    break

            except (ValueError, json.JSONDecodeError) as exc:
                logger.warning("Provider %s validation error: %s", provider, exc)
                if not schema_retried:
                    schema_retried = True
                    prompt_user = (
                        user
                        + "\nSTRICT: Output ONLY valid JSON matching the schema, using ONLY the numbers provided in the input."
                    )
                    continue
                _record_failure(provider)
                break

            except Exception as exc:
                _record_failure(provider)
                logger.warning("Provider %s error: %s", provider, exc)
                break

    _record_success("rules")
    return (rules_fallback() if rules_fallback is not None else {}), "rules"


async def generate_json(
    system: str,
    user: str,
    schema: type[BaseModel] | None = None,
    *,
    task: str = "verdict",
    public_data_only: bool = True,
    validator: Callable[[dict[str, Any]], bool] | None = None,
    rules_fallback: Callable[[], dict[str, Any]] | None = None,
) -> dict[str, Any]:
    """Unified interface: generate_json(system, user, schema) -> dict."""
    result, _ = await generate_json_with_meta(
        system,
        user,
        schema,
        task=task,
        public_data_only=public_data_only,
        validator=validator,
        rules_fallback=rules_fallback,
    )
    return result
