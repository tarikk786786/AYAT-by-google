"""Silero VAD port slice 1 — honest-unavailable contract + pipeline wiring.

Real-model inference is exercised manually once silero_vad.onnx is present
(AYAT_SILERO_VAD_PATH); CI runs the unavailable contract so it never fakes.
"""
import os
import unittest

os.environ.setdefault("PYTHONPATH", "")
from ayat.voice.pipeline import TrueBargeInController  # noqa: E402
from ayat.voice.vad_silero import SileroVad  # noqa: E402


class TestSileroHonestUnavailable(unittest.TestCase):
    def test_missing_model_reports_unavailable(self):
        vad = SileroVad(model_path="/nonexistent/silero_vad.onnx")
        st = vad.status()
        self.assertFalse(st["available"])
        self.assertFalse(st["modelPresent"])
        self.assertIn("model missing", st["error"])

    def test_probability_none_when_unavailable(self):
        vad = SileroVad(model_path="/nonexistent/silero_vad.onnx")
        self.assertIsNone(vad.probability([0.0] * 512))

    def test_pipeline_diagnostics_exposes_silero_status(self):
        diag = TrueBargeInController().diagnostics()
        self.assertIn("sileroVad", diag)
        self.assertEqual(diag["sileroVad"]["engine"], "silero_vad")

    def test_pipeline_frame_ok_without_model(self):
        ctl = TrueBargeInController()
        self.assertIsNone(ctl.process_capture_frame([0.005] * 512))


if __name__ == "__main__":
    unittest.main()
