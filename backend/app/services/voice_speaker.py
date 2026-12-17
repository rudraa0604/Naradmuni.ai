from __future__ import annotations

import logging
import threading
from typing import Any

import numpy as np
from scipy.fft import dct

from app.core.config import get_settings
from app.services.voice_stt import decode_audio_to_16k_mono

logger = logging.getLogger("naradmuni.voice_speaker")

_ecapa_lock = threading.Lock()
_ecapa_model: Any = None
_ecapa_checked = False


def _try_load_ecapa() -> Any:
    global _ecapa_model, _ecapa_checked
    if _ecapa_checked:
        return _ecapa_model
    with _ecapa_lock:
        if _ecapa_checked:
            return _ecapa_model
        _ecapa_checked = True
        try:
            from speechbrain.inference.speaker import EncoderClassifier  # type: ignore

            _ecapa_model = EncoderClassifier.from_hparams(
                source="speechbrain/spkrec-ecapa-voxceleb",
                run_opts={"device": "cpu"},
            )
        except Exception as exc:
            logger.info("SpeechBrain ECAPA unavailable (%s); using spectral MFCC embedding", exc)
            _ecapa_model = None
        return _ecapa_model


def _spectral_mfcc_embedding(waveform: np.ndarray, sr: int = 16000) -> np.ndarray:
    """Compute a normalized 64-dim speaker voiceprint from log-mel MFCC statistics."""
    if len(waveform) < 800:
        return np.zeros(64, dtype=np.float32)

    # Pre-emphasis + energy normalization
    sig = waveform.astype(np.float64)
    sig = sig - np.mean(sig)
    peak = np.max(np.abs(sig))
    if peak > 0:
        sig = sig / peak

    frame_len = 400  # 25ms at 16kHz
    hop = 160        # 10ms
    if len(sig) < frame_len:
        sig = np.pad(sig, (0, frame_len - len(sig)))

    num_frames = 1 + (len(sig) - frame_len) // hop
    win = np.hamming(frame_len)
    frames = np.lib.stride_tricks.sliding_window_view(sig, frame_len)[::hop][:num_frames] * win

    # Keep voiced/active frames above 15% median energy
    energies = np.mean(frames**2, axis=1)
    thresh = max(1e-7, float(np.median(energies)) * 0.25)
    active = frames[energies >= thresh]
    if len(active) == 0:
        active = frames

    n_fft = 512
    mag = np.abs(np.fft.rfft(active, n=n_fft)) ** 2

    # 32-band triangular mel filterbank (80 Hz - 7600 Hz)
    def hz_to_mel(hz: float) -> float:
        return 2595.0 * np.log10(1.0 + hz / 700.0)

    def mel_to_hz(mel: float) -> float:
        return 700.0 * (10.0 ** (mel / 2595.0) - 1.0)

    n_mels = 32
    mel_pts = np.linspace(hz_to_mel(80.0), hz_to_mel(7600.0), n_mels + 2)
    bins = np.floor((n_fft + 1) * mel_to_hz(mel_pts) / sr).astype(int)
    fbank = np.zeros((n_mels, n_fft // 2 + 1))
    for m in range(1, n_mels + 1):
        left, center, right = bins[m - 1], bins[m], bins[m + 1]
        for k in range(left, center):
            if center > left:
                fbank[m - 1, k] = (k - left) / (center - left)
        for k in range(center, right):
            if right > center:
                fbank[m - 1, k] = (right - k) / (right - center)

    mel_spec = np.log(np.maximum(1e-9, mag @ fbank.T))
    mfcc = dct(mel_spec, type=2, axis=1, norm="ortho")[:, :32]

    # Mean + std across frames -> 64-dim speaker vector
    feat = np.concatenate([np.mean(mfcc, axis=0), np.std(mfcc, axis=0)]).astype(np.float32)
    norm = float(np.linalg.norm(feat))
    if norm > 0:
        feat /= norm
    return feat


def extract_embedding_from_waveform(waveform: np.ndarray, sr: int = 16000) -> np.ndarray:
    ecapa = _try_load_ecapa()
    if ecapa is not None and len(waveform) >= 1600:
        try:
            import torch  # type: ignore

            tensor = torch.from_numpy(waveform).unsqueeze(0).float()
            with torch.no_grad():
                emb = ecapa.encode_batch(tensor).squeeze().cpu().numpy().astype(np.float32)
            norm = float(np.linalg.norm(emb))
            if norm > 0:
                emb /= norm
            return emb
        except Exception as exc:
            logger.warning("ECAPA encode_batch failed, using spectral fallback: %s", exc)

    return _spectral_mfcc_embedding(waveform, sr=sr)


def extract_embedding_from_bytes(audio_bytes: bytes) -> np.ndarray:
    waveform, sr = decode_audio_to_16k_mono(audio_bytes)
    return extract_embedding_from_waveform(waveform, sr=sr)


def enroll_embeddings(clips: list[bytes]) -> bytes:
    """Average L2-normalized speaker embeddings across enrollment clips."""
    vecs = [extract_embedding_from_bytes(c) for c in clips]
    valid = [v for v in vecs if float(np.linalg.norm(v)) > 0]
    if not valid:
        raise ValueError("Could not extract voice features from the provided audio.")

    # Ensure matching dimensionality (use smallest common or modal dim)
    target_dim = valid[0].shape[0]
    aligned = [v for v in valid if v.shape[0] == target_dim]
    avg = np.mean(np.stack(aligned, axis=0), axis=0).astype(np.float32)
    norm = float(np.linalg.norm(avg))
    if norm > 0:
        avg /= norm
    return avg.tobytes()


def verify_speaker(audio_bytes: bytes, stored_embedding: bytes) -> tuple[bool, float]:
    """Compare incoming audio against stored embedding using cosine similarity."""
    probe = extract_embedding_from_bytes(audio_bytes)
    ref = np.frombuffer(stored_embedding, dtype=np.float32)

    if probe.shape != ref.shape or float(np.linalg.norm(probe)) == 0 or float(np.linalg.norm(ref)) == 0:
        return False, 0.0

    sim = float(np.dot(probe, ref) / (np.linalg.norm(probe) * np.linalg.norm(ref)))
    threshold = get_settings().voice_match_threshold
    matched = sim >= threshold
    if not matched:
        logger.info("Voice verification rejected (similarity=%.3f < threshold=%.3f)", sim, threshold)
    return matched, round(sim, 3)
