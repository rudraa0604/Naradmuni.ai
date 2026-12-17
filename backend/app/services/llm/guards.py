from __future__ import annotations

import re
from typing import Any

BANNED_PATTERN = re.compile(
    r"\b(buy|sell|guaranteed|sure\s*shot|will\s+definitely|sure)\b",
    re.IGNORECASE,
)

NUMBER_PATTERN = re.compile(r"(?<![A-Za-z0-9_])[-+]?\d+(?:,\d{3})*(?:\.\d+)?%?")

# Standard structural / timeframe labels that do not represent invented data
COMMON_INDICATOR_LABELS = {1.0, 3.0, 5.0, 10.0, 14.0, 15.0, 20.0, 30.0, 40.0, 50.0, 52.0, 60.0, 100.0, 200.0}


def contains_banned_language(text: str) -> bool:
    return bool(BANNED_PATTERN.search(text))


def _extract_numbers_from_text(text: str) -> list[float]:
    nums: list[float] = []
    for raw in NUMBER_PATTERN.findall(text):
        cleaned = raw.rstrip("%").replace(",", "")
        try:
            nums.append(abs(float(cleaned)))
        except ValueError:
            continue
    return nums


def collect_input_numbers(obj: Any) -> list[float]:
    """Recursively collect all numeric values (and numbers inside strings) from input JSON."""
    found: list[float] = []
    if isinstance(obj, bool):
        return found
    if isinstance(obj, (int, float)):
        found.append(abs(float(obj)))
    elif isinstance(obj, str):
        found.extend(_extract_numbers_from_text(obj))
    elif isinstance(obj, dict):
        for v in obj.values():
            found.extend(collect_input_numbers(v))
    elif isinstance(obj, (list, tuple)):
        for item in obj:
            found.extend(collect_input_numbers(item))
    return found


def numbers_grounded_in_input(
    output_texts: list[str],
    input_payload: Any,
    *,
    allow_common_labels: bool = True,
) -> tuple[bool, list[float]]:
    """Verify every number/percent/price mentioned in LLM output exists in input JSON (allowing rounding)."""
    allowed = collect_input_numbers(input_payload)
    if allow_common_labels:
        allowed.extend(COMMON_INDICATOR_LABELS)

    unmatched: list[float] = []
    for text in output_texts:
        for num in _extract_numbers_from_text(text):
            matched = False
            for ref in allowed:
                # Allow integer rounding (e.g. 68.4 -> 68) or 1.5% relative tolerance
                if abs(num - ref) <= 0.6 or (ref > 0 and abs(num - ref) / ref <= 0.015):
                    matched = True
                    break
            if not matched:
                unmatched.append(num)

    return len(unmatched) == 0, unmatched
