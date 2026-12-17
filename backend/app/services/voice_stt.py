from __future__ import annotations

import base64
import io
import logging
import threading
from typing import Any

import httpx
import numpy as np

from app.core.config import get_settings

logger = logging.getLogger("naradmuni.voice_stt")

_model_lock = threading.Lock()
_whisper_model: Any = None
_cached_gemini_audio_model: str | None = None


def decode_audio_to_16k_mono(audio_bytes: bytes) -> tuple[np.ndarray, int]:
    """Decode wav/webm/ogg/mp3 bytes in memory into 16kHz mono float32 PCM."""
    if not audio_bytes:
        return np.zeros(0, dtype=np.float32), 16000

    # 1. Try soundfile first (fast for WAV/FLAC/OGG)
    try:
        import soundfile as sf

        data, sr = sf.read(io.BytesIO(audio_bytes), dtype="float32", always_2d=True)
        mono = data.mean(axis=1)
        if sr != 16000 and len(mono) > 0:
            from scipy.signal import resample_poly
            from math import gcd

            g = gcd(16000, sr)
            mono = resample_poly(mono, 16000 // g, sr // g).astype(np.float32)
        return mono, 16000
    except Exception:
        pass

    # 2. Try PyAV (handles browser MediaRecorder webm/opus/mp4)
    try:
        import av

        container = av.open(io.BytesIO(audio_bytes))
        resampler = av.AudioResampler(format="fltp", layout="mono", rate=16000)
        chunks: list[np.ndarray] = []
        for frame in container.decode(audio=0):
            resampled_frames = resampler.resample(frame)
            for rf in resampled_frames:
                arr = rf.to_ndarray()
                chunks.append(arr.reshape(-1))
        container.close()
        if chunks:
            return np.concatenate(chunks).astype(np.float32), 16000
    except Exception as exc:
        logger.warning("PyAV audio decode failed: %s", exc)

    return np.zeros(0, dtype=np.float32), 16000


def _detect_mime(audio_bytes: bytes) -> str:
    if audio_bytes.startswith(b"RIFF") and b"WAVE" in audio_bytes[:16]:
        return "audio/wav"
    if audio_bytes.startswith(b"OggS"):
        return "audio/ogg"
    if audio_bytes.startswith(b"ID3") or audio_bytes[:2] == b"\xff\xfb":
        return "audio/mpeg"
    return "audio/webm"


def _transcribe_groq_whisper_sync(audio_bytes: bytes) -> str:
    """Fast free-tier Whisper transcription via Groq OpenAI-compatible audio endpoint."""
    key = get_settings().groq_api_key.split(",")[0].strip()
    if not key or len(audio_bytes) < 512:
        return ""
    mime = _detect_mime(audio_bytes)
    ext = mime.split("/")[-1]
    try:
        with httpx.Client(timeout=6.0) as client:
            resp = client.post(
                "https://api.groq.com/openai/v1/audio/transcriptions",
                headers={"Authorization": f"Bearer {key}"},
                data={
                    "model": "whisper-large-v3-turbo",
                    "response_format": "json",
                    "prompt": "Hello Narad, Bank of India, State Bank of India, TCS, Reliance, NSE share research in Hindi or English.",
                },
                files={"file": (f"clip.{ext}", audio_bytes, mime)},
            )
        if resp.status_code == 200:
            return (resp.json().get("text") or "").strip()
    except Exception as exc:
        logger.debug("Groq whisper fallback failed: %s", exc)
    return ""


def _discover_gemini_audio_model_sync(api_key: str) -> str:
    global _cached_gemini_audio_model
    if _cached_gemini_audio_model:
        return _cached_gemini_audio_model
    with httpx.Client(timeout=5.0) as client:
        resp = client.get(
            "https://generativelanguage.googleapis.com/v1beta/models",
            headers={"x-goog-api-key": api_key},
        )
        if resp.status_code == 200:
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
                        _cached_gemini_audio_model = c
                        return c
            if candidates:
                _cached_gemini_audio_model = candidates[0]
                return candidates[0]
    return ""


def _transcribe_gemini_audio_sync(audio_bytes: bytes) -> str:
    """Fast free-tier Hindi/English/Hinglish speech transcription via Gemini audio."""
    settings = get_settings()
    key = settings.gemini_api_key.split(",")[0].strip()
    if not key or len(audio_bytes) < 512:
        return ""
    try:
        model_name = settings.gemini_model.strip() or _discover_gemini_audio_model_sync(key)
        if not model_name:
            return ""
        mime = _detect_mime(audio_bytes)
        b64 = base64.b64encode(audio_bytes).decode("ascii")
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{model_name}:generateContent"
        body = {
            "contents": [
                {
                    "role": "user",
                    "parts": [
                        {
                            "text": (
                                "Transcribe the user's spoken Indian stock-market request verbatim "
                                "(Hindi, Hinglish, or English). Preserve company names clearly "
                                "(e.g., Bank of India, SBI, TCS, Reliance). Output ONLY the plain transcript text."
                            )
                        },
                        {"inlineData": {"mimeType": mime, "data": b64}},
                    ],
                }
            ],
            "generationConfig": {"temperature": 0.0, "maxOutputTokens": 120},
        }
        with httpx.Client(timeout=6.0) as client:
            resp = client.post(
                url,
                headers={"x-goog-api-key": key, "content-type": "application/json"},
                json=body,
            )
        if resp.status_code == 200:
            candidates = resp.json().get("candidates") or []
            if candidates:
                parts = (candidates[0].get("content") or {}).get("parts") or []
                return "".join(p.get("text", "") for p in parts if isinstance(p, dict)).strip()
    except Exception as exc:
        logger.debug("Gemini audio STT fallback failed: %s", exc)
    return ""


def _get_whisper_model() -> Any:
    global _whisper_model
    if _whisper_model is not None:
        return _whisper_model
    with _model_lock:
        if _whisper_model is not None:
            return _whisper_model
        from faster_whisper import WhisperModel

        settings = get_settings()
        _whisper_model = WhisperModel(
            settings.whisper_model,
            device="cpu",
            compute_type="int8",
        )
        return _whisper_model


def _is_whisper_cached() -> bool:
    """Avoid blocking live voice commands on a multi-hundred-MB model download."""
    from pathlib import Path

    settings = get_settings()
    hf_hub = Path.home() / ".cache" / "huggingface" / "hub"
    if not hf_hub.exists():
        return False
    model_key = f"faster-whisper-{settings.whisper_model}".lower()
    return any(model_key in p.name.lower() for p in hf_hub.iterdir() if p.is_dir())


def transcribe_audio_sync(audio_bytes: bytes, *, allow_download: bool = False) -> str:
    """Transcribe Hindi/English/Hinglish speech via fast free cloud STT or local faster-whisper."""
    if not audio_bytes:
        return ""

    # 1. Free Groq Whisper (~0.3s multilingual) if configured
    text = _transcribe_groq_whisper_sync(audio_bytes)
    if text:
        return text

    # 2. Free Gemini Audio (~0.7s Hindi+English stock accuracy) if GEMINI_API_KEY configured
    text = _transcribe_gemini_audio_sync(audio_bytes)
    if text:
        return text

    # 3. Offline faster-whisper fallback (only download if explicitly allowed)
    if not allow_download and _whisper_model is None and not _is_whisper_cached():
        return ""
    waveform, _ = decode_audio_to_16k_mono(audio_bytes)
    if len(waveform) < 1600:
        return ""
    try:
        model = _get_whisper_model()
        segments, _ = model.transcribe(
            waveform,
            beam_size=1,
            vad_filter=True,
            language=None,
        )
        return " ".join(seg.text.strip() for seg in segments).strip()
    except Exception as exc:
        logger.warning("faster-whisper transcription failed: %s", exc)
        return ""
