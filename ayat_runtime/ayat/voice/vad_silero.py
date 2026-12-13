"""Silero VAD — real ONNX inference for AYAT (clean-room port).

Mark-LVIII-class capability, AYAT-original implementation:
- Lazy: onnxruntime + model load only on first use (low-power rule).
- Honest: if the model file or onnxruntime is missing, `available` is False
  and callers fall back to the energy gate — never fake a score.
- Contract: 512-sample frames @16kHz with recurrent state (Silero v5 API),
  reset on stream boundaries.

Model: silero_vad.onnx (MIT, snakers4/silero-vad) — drop it beside this file
or set AYAT_SILERO_VAD_PATH. The model is NOT bundled in this repo.
"""
from __future__ import annotations

import os
import threading
from pathlib import Path
from typing import List, Optional

_MODEL_HERE = Path(__file__).with_name("silero_vad.onnx")
_SAMPLE_RATE = 16000
_FRAME = 512


class SileroVad:
    def __init__(self, model_path: Optional[str] = None) -> None:
        self._path = Path(model_path or os.environ.get("AYAT_SILERO_VAD_PATH") or _MODEL_HERE)
        self._session = None
        self._state = None
        self._context = None
        self._lock = threading.Lock()
        self._load_error: Optional[str] = None
        self._tried = False

    # -- lifecycle ---------------------------------------------------------
    def available(self) -> bool:
        self._ensure_loaded()
        return self._session is not None

    def status(self) -> dict:
        ok = self.available()
        return {
            "available": ok,
            "engine": "silero_vad",
            "modelPath": str(self._path),
            "modelPresent": self._path.exists(),
            "error": None if ok else (self._load_error or "not_loaded"),
        }

    def _ensure_loaded(self) -> None:
        if self._tried:
            return
        self._tried = True
        try:
            import onnxruntime as ort  # type: ignore[import-not-found]
        except Exception as exc:  # noqa: BLE001
            self._load_error = f"onnxruntime unavailable: {exc}"
            return
        if not self._path.exists():
            self._load_error = f"model missing at {self._path} (set AYAT_SILERO_VAD_PATH)"
            return
        try:
            so = ort.SessionOptions()
            so.intra_op_num_threads = 1
            so.inter_op_num_threads = 1
            self._session = ort.InferenceSession(str(self._path), sess_options=so, providers=["CPUExecutionProvider"])
            self.reset()
        except Exception as exc:  # noqa: BLE001
            self._session = None
            self._load_error = f"model load failed: {exc}"

    def reset(self) -> None:
        import numpy as np

        self._state = np.zeros((2, 1, 128), dtype=np.float32)
        self._context = np.zeros((1, 0), dtype=np.float32)

    # -- inference ---------------------------------------------------------
    def probability(self, samples: List[float]) -> Optional[float]:
        """Speech probability for one 512-sample frame; None if unavailable."""
        if not self.available():
            return None
        import numpy as np

        with self._lock:
            x = np.asarray(samples[:_FRAME], dtype=np.float32).reshape(1, -1)
            if x.shape[1] < _FRAME:
                x = np.pad(x, ((0, 0), (0, _FRAME - x.shape[1])))
            inp = np.concatenate([self._context, x], axis=1) if self._context.size else x
            out, self._state = self._session.run(
                None,
                {"input": inp, "state": self._state, "sr": np.array(_SAMPLE_RATE, dtype=np.int64)},
            )
            # Silero v5 keeps a 64-sample context tail for the next frame.
            self._context = x[:, -64:]
            return float(out[0][0])
