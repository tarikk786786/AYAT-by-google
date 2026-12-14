"""Wake-word engine — real openWakeWord ONNX inference for AYAT (clean-room).

Slice 2 port. Behaviour contract (behaviour only, no copied code):
- 100% local: audio never leaves the PC for wake detection.
- Privacy gate: when disabled, NO model load, NO capture, honest status.
- Lazy: openwakeword import + model load happen only on first use.
- Honest unavailable: package/model missing -> available=False with a
  reason; callers keep the transcript substring fallback, never fake a hit.
- Phrase honesty: openWakeWord pretrained models are fixed-phrase. Only
  phrases with a real model file resolve to an audio engine; any other
  phrase (including the default "Hey Ayat" until its model is trained and
  dropped in) reports unavailable-for-phrase and stays on the transcript
  path. Nothing here silently listens for a different phrase.

Audio contract mirrors vad_silero: 16 kHz mono float samples in
[-1, 1]; the engine converts to int16 for openWakeWord's predict().
"""

from __future__ import annotations

import importlib.util
import os
import threading
from pathlib import Path
from typing import Dict, List, Optional

_MODELS_DIR = Path(__file__).with_name("wake_models")
_FRAME = 1280  # 80 ms @ 16 kHz — openWakeWord's expected chunk


def _model_candidates(phrase: str) -> List[Path]:
    stem = "_".join(phrase.strip().lower().split()) or "hey_ayat"
    env = os.environ.get("AYAT_WAKE_MODEL_PATH")
    out: List[Path] = []
    if env:
        out.append(Path(env))
    out.append(_MODELS_DIR / f"{stem}.onnx")
    out.append(Path(__file__).with_name(f"{stem}.onnx"))
    return out


class WakeWordEngine:
    """Stateful openWakeWord wrapper. One instance per pipeline."""

    def __init__(
        self,
        phrase: str = "Hey Ayat",
        threshold: float = 0.5,
        model_path: Optional[str] = None,
    ) -> None:
        self._phrase = phrase
        self._threshold = max(0.05, min(0.99, float(threshold)))
        self._explicit = Path(model_path) if model_path else None
        self._model = None
        self._tried = False
        self._load_error: Optional[str] = None
        self._lock = threading.Lock()
        self.detected_count = 0
        self.last_score: Optional[float] = None

    # -- lifecycle ---------------------------------------------------------
    def _model_path(self) -> Optional[Path]:
        if self._explicit is not None:
            return self._explicit
        for cand in _model_candidates(self._phrase):
            if cand.exists():
                return cand
        return None

    def available(self) -> bool:
        self._ensure_loaded()
        return self._model is not None

    def status(self) -> Dict[str, object]:
        path = self._model_path()
        installed = importlib.util.find_spec("openwakeword") is not None
        return {
            "engine": "openwakeword",
            "available": self.available(),
            "packageInstalled": installed,
            "phrase": self._phrase,
            "modelPath": str(path) if path else None,
            "modelPresent": path.exists() if path else False,
            "threshold": self._threshold,
            "detectedCount": self.detected_count,
            "lastScore": self.last_score,
            "privacy": "100% local; no audio leaves the PC for wake detection.",
            "error": None if self._model is not None else (self._load_error or "not_loaded"),
        }

    def _ensure_loaded(self) -> None:
        if self._tried:
            return
        self._tried = True
        if importlib.util.find_spec("openwakeword") is None:
            self._load_error = "openwakeword not installed (pip install openwakeword)"
            return
        path = self._model_path()
        if path is None:
            self._load_error = (
                f"no ONNX model for phrase {self._phrase!r} — train 'Hey Ayat' and drop it in "
                f"{_MODELS_DIR} as hey_ayat.onnx (fixed-phrase engine; transcript fallback stays active)"
            )
            return
        try:
            from openwakeword.model import Model  # type: ignore[import-not-found]

            self._model = Model(wakeword_models_path=str(path.parent), inference_framework="onnx")
            self._model.reset()
        except Exception as exc:  # noqa: BLE001
            self._model = None
            self._load_error = f"model load failed: {exc}"

    def reset(self) -> None:
        with self._lock:
            if self._model is not None:
                try:
                    self._model.reset()
                except Exception:  # noqa: BLE001
                    pass

    # -- inference ---------------------------------------------------------
    def process_frame(self, samples: List[float]) -> Optional[float]:
        """Score one frame; return the best model score, or None if unavailable.

        Samples are 16 kHz mono floats in [-1, 1] (same contract as VAD).
        Short frames are zero-padded: openWakeWord is streaming, but a
        padded partial frame is still a truthful (low) score, not a fake hit.
        """
        if not self.available():
            return None
        import numpy as np

        frame = np.asarray(samples[:_FRAME], dtype=np.float32)
        if frame.size < _FRAME:
            frame = np.pad(frame, (0, _FRAME - frame.size))
        int16 = np.clip(frame * 32768.0, -32768, 32767).astype(np.int16)
        with self._lock:
            preds = self._model.predict(int16) or {}
            best = max((float(v) for v in preds.values()), default=0.0)
        self.last_score = best
        return best

    def detected(self, samples: List[float]) -> bool:
        score = self.process_frame(samples)
        if score is None:
            return False
        if score >= self._threshold:
            self.detected_count += 1
            self.reset()
            return True
        return False
