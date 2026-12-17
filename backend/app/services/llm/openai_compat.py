from __future__ import annotations

from dataclasses import dataclass, field
import httpx


class ProviderRateLimitError(Exception):
    """Raised when an upstream provider returns HTTP 429."""


class ProviderError(Exception):
    """Raised when an upstream provider fails or is misconfigured."""


def extract_json_text(raw: str) -> str:
    text = raw.strip()
    if text.startswith("```"):
        lines = text.splitlines()
        if lines and lines[0].startswith("```"):
            lines = lines[1:]
        if lines and lines[-1].strip() == "```":
            lines = lines[:-1]
        text = "\n".join(lines).strip()
        if text.lower().startswith("json"):
            text = text[4:].strip()
    return text


@dataclass
class OpenAICompatProvider:
    """Generic OpenAI-compatible chat completions provider for free tiers."""

    name: str
    base_url: str
    model: str
    require_free_suffix: bool = False
    supports_json_mode: bool = True
    extra_headers: dict[str, str] = field(default_factory=dict)

    async def complete_json(self, *, api_key: str, system: str, user: str) -> str:
        key = api_key.strip()
        model = self.model.strip()
        if not key:
            raise ProviderError(f"{self.name} API key missing")
        if not model:
            raise ProviderError(f"{self.name} model not configured in env")
        if self.require_free_suffix and not model.endswith(":free"):
            raise ProviderError(f"{self.name} model must end with :free")

        url = f"{self.base_url.rstrip('/')}/chat/completions"
        headers = {
            "Authorization": f"Bearer {key}",
            "Content-Type": "application/json",
            **self.extra_headers,
        }
        body: dict = {
            "model": model,
            "messages": [
                {"role": "system", "content": system},
                {"role": "user", "content": user},
            ],
            "temperature": 0.2,
        }
        if self.supports_json_mode:
            body["response_format"] = {"type": "json_object"}

        async with httpx.AsyncClient(timeout=20.0) as client:
            resp = await client.post(url, headers=headers, json=body)

        if resp.status_code == 429:
            raise ProviderRateLimitError(f"{self.name} 429 rate limit")
        if resp.status_code >= 400:
            raise ProviderError(f"{self.name} HTTP {resp.status_code}")

        data = resp.json()
        choices = data.get("choices") or []
        if not choices:
            raise ProviderError(f"{self.name} returned empty choices")
        content = (choices[0].get("message") or {}).get("content") or ""
        return extract_json_text(content)
