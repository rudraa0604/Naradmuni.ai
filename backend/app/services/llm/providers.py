from __future__ import annotations

from typing import Any
import httpx

from app.core.config import Settings, parse_csv_list
from app.services.llm.openai_compat import (
    OpenAICompatProvider,
    ProviderError,
    ProviderRateLimitError,
    extract_json_text,
)

_cached_gemini_model: str | None = None


async def _discover_free_gemini_model(api_key: str) -> str:
    """Query Google AI Studio models list so no deprecated model ID is hardcoded."""
    global _cached_gemini_model
    if _cached_gemini_model:
        return _cached_gemini_model

    async with httpx.AsyncClient(timeout=10.0) as client:
        resp = await client.get(
            "https://generativelanguage.googleapis.com/v1beta/models",
            headers={"x-goog-api-key": api_key},
        )
        if resp.status_code == 429:
            raise ProviderRateLimitError("Gemini model discovery rate limited")
        if resp.status_code >= 400:
            raise ProviderError(f"Gemini model discovery failed ({resp.status_code})")

        models = resp.json().get("models", [])
        candidates = [
            m.get("name", "").removeprefix("models/")
            for m in models
            if "generateContent" in (m.get("supportedGenerationMethods") or [])
            and "gemini" in (m.get("name") or "").lower()
            and "embedding" not in (m.get("name") or "").lower()
        ]
        for pref in ("flash-lite", "flash", "hydrogen"):
            for c in candidates:
                if pref in c.lower():
                    _cached_gemini_model = c
                    return c
        if candidates:
            _cached_gemini_model = candidates[0]
            return candidates[0]
    raise ProviderError("No Gemini generateContent model available")


async def call_gemini(
    *,
    api_key: str,
    model: str,
    system: str,
    user: str,
) -> str:
    key = api_key.strip()
    if not key:
        raise ProviderError("Gemini API key missing")

    chosen_model = model.strip() or await _discover_free_gemini_model(key)
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{chosen_model}:generateContent"

    body: dict[str, Any] = {
        "system_instruction": {"parts": [{"text": system}]},
        "contents": [{"role": "user", "parts": [{"text": user}]}],
        "generationConfig": {
            "responseMimeType": "application/json",
            "temperature": 0.2,
        },
    }

    async with httpx.AsyncClient(timeout=20.0) as client:
        resp = await client.post(
            url,
            headers={
                "x-goog-api-key": key,
                "content-type": "application/json",
            },
            json=body,
        )

    if resp.status_code == 429:
        raise ProviderRateLimitError("Gemini 429 rate limit")
    if resp.status_code >= 400:
        raise ProviderError(f"Gemini HTTP {resp.status_code}")

    data = resp.json()
    candidates = data.get("candidates") or []
    if not candidates:
        raise ProviderError("Gemini returned empty candidates")
    parts = (candidates[0].get("content") or {}).get("parts") or []
    text = "".join(p.get("text", "") for p in parts if isinstance(p, dict))
    return extract_json_text(text)


def build_openai_compat_provider(name: str, settings: Settings) -> OpenAICompatProvider | None:
    if name == "groq":
        return OpenAICompatProvider(
            name="groq",
            base_url="https://api.groq.com/openai/v1",
            model=settings.groq_model,
        )
    if name == "cerebras":
        return OpenAICompatProvider(
            name="cerebras",
            base_url="https://api.cerebras.ai/v1",
            model=settings.cerebras_model,
        )
    if name == "openrouter":
        return OpenAICompatProvider(
            name="openrouter",
            base_url="https://openrouter.ai/api/v1",
            model=settings.openrouter_model,
            require_free_suffix=True,
            extra_headers={
                "HTTP-Referer": "https://naradmuni.ai",
                "X-Title": "Naradmuni.ai",
            },
        )
    if name == "cloudflare":
        acct = settings.cloudflare_account_id.strip()
        if not acct:
            return None
        return OpenAICompatProvider(
            name="cloudflare",
            base_url=f"https://api.cloudflare.com/client/v4/accounts/{acct}/ai/v1",
            model=settings.cloudflare_model,
            supports_json_mode=False,
        )
    if name == "nvidia":
        return OpenAICompatProvider(
            name="nvidia",
            base_url="https://integrate.api.nvidia.com/v1",
            model=settings.nvidia_model,
            supports_json_mode=False,
        )
    if name == "mistral":
        return OpenAICompatProvider(
            name="mistral",
            base_url="https://api.mistral.ai/v1",
            model=settings.mistral_model,
        )
    if name == "huggingface":
        return OpenAICompatProvider(
            name="huggingface",
            base_url="https://router.huggingface.co/v1",
            model=settings.hf_model,
            supports_json_mode=False,
        )
    return None


def get_provider_keys(name: str, settings: Settings) -> list[str]:
    raw_map = {
        "gemini": settings.gemini_api_key,
        "groq": settings.groq_api_key,
        "cerebras": settings.cerebras_api_key,
        "openrouter": settings.openrouter_api_key,
        "cloudflare": settings.cloudflare_api_token,
        "nvidia": settings.nvidia_api_key,
        "mistral": settings.mistral_api_key,
        "huggingface": settings.hf_api_key,
    }
    return parse_csv_list(raw_map.get(name, ""))


def is_provider_configured(name: str, settings: Settings, *, public_data_only: bool = True) -> bool:
    if name == "rules":
        return True
    keys = get_provider_keys(name, settings)
    if not keys:
        return False
    if name == "gemini":
        return True
    if name == "groq":
        return bool(settings.groq_model.strip())
    if name == "cerebras":
        return bool(settings.cerebras_model.strip())
    if name == "openrouter":
        return bool(settings.openrouter_model.strip().endswith(":free"))
    if name == "cloudflare":
        return bool(settings.cloudflare_account_id.strip() and settings.cloudflare_model.strip())
    if name == "nvidia":
        return bool(settings.nvidia_model.strip())
    if name == "mistral":
        # Mistral is OFF by default and only allowed for public market data
        return bool(settings.mistral_allowed and public_data_only and settings.mistral_model.strip())
    if name == "huggingface":
        return bool(settings.hf_model.strip())
    return False
