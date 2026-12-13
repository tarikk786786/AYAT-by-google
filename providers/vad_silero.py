"""
Silero VAD — the speech gate for the local pipeline (blueprint §8).

WHAT WAS HERE BEFORE
    `engine_pipeline` decided "the user has finished" from RMS energy against
    a learned noise floor. That works in a quiet room and sunsets in a noisy
    one: a fan, a television, a keyboard all sit above a floor learned in
    silence, and the turn detector either flushes early or never. RMS also
    cannot tell speech from a cough, which is why the old code needed a
    250 ms minimum-speech rule on top of it.

WHAT THIS ADDS
    Silero's ONNX voice-activity model: 512 samples (32 ms at 16 kHz) in,
    one speech probability out, with the recurrent state carried between
    frames. It is a few megabytes, CPU-only, and measured in the AYAT
    codebase at ~0.2 ms per frame — cheap enough to sit in the microphone
    path of the pipeline engine, which is the only place it runs.

    It is a GATE, not a replacement: when the model is not installed, or
    errors, `probability()` returns None and the engine falls back to the
    RMS floor it always had. Local mode must never get worse because an
    optional extra is missing — the same rule the rest of this folder keeps.

THE MODEL FILE
    `silero_vad.onnx`, looked for in this order:
      1. `models/` beside the app (the documented install location),
      2. next to this file,
      3. `pip install silero-vad`'s bundled copy.
    `onnxruntime` is a dependency of faster-whisper and Piper, so it is
    normally already present; when it is not, `available()` is False and
    nothing changes. Downloading weights is the owner's one-click action in
    the providers panel — never a silent side effect of starting the app.
"""
from __future__ import annotations

import importlib.util
import threading
from pathlib import Path
from typing import Optional

_FRAME = 512            # 32 ms at 16 kHz — Silero's native window
_RATE = 16_000


def _model_candidates() -> list[Path]:
    here = Path(__file__).resolve().parent
    root = here.parent
    out = [root / "models" / "silero_vad.onnx",
           here / "silero_vad.onnx",
           here.parent / "models" / "silero_vad.onnx"]
    spec = importlib.util.find_spec("silero_vad")
    if spec is not None and spec.origin:
        pkg = Path(spec.origin).resolve().parent
        out += [pkg / "data" / "silero_vad.onnx", pkg / "silero_vad.onnx"]
    return out


def find_model() -> Optional[Path]:
    for cand in _model_candidates():
        try:
            if cand.is_file() and cand.stat().st_size > 100_000:
                return cand
        except OSError:
            continue
    return None


def available() -> bool:
    """True when both the runtime and a model file are present. Cheap:
    find_spec only, no import, so the panel can ask freely."""
    if importlib.util.find_spec("onnxruntime") is None:
        return False
    return find_model() is not None


class SileroVAD:
    """Stateful Silero VAD over 16 kHz mono PCM16.

    One instance per pipeline engine. `probability()` is fed frames in
    order — the model is recurrent, so out-of-order or repeated frames
    corrupt its state; `reset()` is called on TTS start and after an
    interruption for the same reason the RMS path resets its counters.
    """

    def __init__(self, model_path: Optional[Path] = None):
        self._session = None
        self._state = None
        self._context = None
        self._lock = threading.Lock()
        self._load_error = ""
        path = model_path or find_model()
        if path is None:
            raise RuntimeError(
                "no Silero VAD model found — put silero_vad.onnx in models/ "
                "or `pip install silero-vad`")
        self._load(path)

    def _load(self, path: Path) -> None:
        import numpy as np
        import onnxruntime as ort

        opts = ort.SessionOptions()
        opts.inter_op_num_threads = 1
        opts.intra_op_num_threads = 1
        opts.log_severity_level = 3
        self._session = ort.InferenceSession(str(path), opts,
                                             providers=["CPUExecutionProvider"])
        dummy = np.zeros((1, _FRAME + 64), dtype=np.float32)
        state = np.zeros((2, 1, 128), dtype=np.float32)
        out = self._session.run(None, {"input": dummy, "state": state,
                                       "sr": np.array(_RATE, dtype=np.int64)})
        # out: [prob (1,1), new_state (2,1,128)]
        self._state = out[1]
        self._context = np.zeros((1, 64), dtype=np.float32)

    @property
    def load_error(self) -> str:
        return self._load_error

    def reset(self) -> None:
        """Forget the recent past. Called when TTS starts speaking and after
        an interruption, so our own voice is never scored as the user's."""
        with self._lock:
            if self._state is not None:
                self._state[:] = 0.0
            if self._context is not None:
                self._context[:] = 0.0

    def probability(self, pcm: bytes) -> Optional[float]:
        """Speech probability for one 32 ms frame, or None if unusable.

        Accepts a frame of any size and scores only its first complete
        512-sample window; shorter input returns None so the caller keeps
        its previous decision rather than being told "silence" by accident.
        """
        if self._session is None or not pcm:
            return None
        import numpy as np

        samples = np.frombuffer(pcm[: _FRAME * 2], dtype="<i2")
        if samples.size < _FRAME:
            return None
        x = samples[:_FRAME].astype(np.float32) / 32768.0
        with self._lock:
            try:
                inp = np.concatenate([self._context, x.reshape(1, -1)], axis=1)
                out, self._state = self._session.run(
                    None, {"input": inp, "state": self._state,
                           "sr": np.array(_RATE, dtype=np.int64)})
                self._context = inp[:, -64:]
                return float(out[0][0])
            except Exception:
                return None


def make_vad() -> Optional[SileroVAD]:
    """A SileroVAD when one can be built, else None. The engine's RMS path
    is the fallback and is never worse for this returning None."""
    if not available():
        return None
    try:
        return SileroVAD()
    except Exception:
        return None
