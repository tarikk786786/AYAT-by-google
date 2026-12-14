"""Wake-word slice 2 — honest-unavailable contract + privacy gate + pipeline wiring.

Real-model inference is exercised manually once a hey_ayat.onnx model is
present; CI asserts the unavailable contract so nothing fakes a detection.
"""
import unittest
from unittest.mock import MagicMock

from ayat.voice.pipeline import TrueBargeInController
from ayat.voice.wake_word import WakeWordEngine


class TestWakeWordHonestUnavailable(unittest.TestCase):
    def test_missing_package_or_model_reports_unavailable(self):
        eng = WakeWordEngine(model_path="/nonexistent/hey_ayat.onnx")
        st = eng.status()
        self.assertFalse(st["available"])
        self.assertFalse(st["modelPresent"])
        self.assertIsNotNone(st["error"])

    def test_process_frame_none_when_unavailable(self):
        eng = WakeWordEngine(model_path="/nonexistent/hey_ayat.onnx")
        self.assertIsNone(eng.process_frame([0.0] * 1280))
        self.assertFalse(eng.detected([0.0] * 1280))

    def test_pipeline_diagnostics_exposes_wake_status(self):
        ctl = TrueBargeInController()
        diag = ctl.diagnostics()
        self.assertIn("wakeWord", diag)
        self.assertEqual(diag["wakeWord"]["engine"], "openwakeword")
        # Default disabled: privacy gate means engine idle, error explains why.
        self.assertFalse(diag["wakeWord"]["available"])
        self.assertIn("privacy gate", diag["wakeWord"]["error"])

    def test_privacy_gate_never_touches_engine_when_disabled(self):
        ctl = TrueBargeInController()
        ctl.vad.wake_word_enabled = False
        ctl._wake_engine = MagicMock()
        self.assertFalse(ctl.detect_wake_word_frame([0.0] * 1280))
        ctl._wake_engine.detected.assert_not_called()

    def test_frame_path_delegates_when_enabled(self):
        ctl = TrueBargeInController()
        ctl.vad.wake_word_enabled = True
        ctl._wake_engine = MagicMock()
        ctl._wake_engine.detected.return_value = True
        self.assertTrue(ctl.detect_wake_word_frame([0.1] * 1280))
        ctl._wake_engine.detected.assert_called_once()

    def test_transcript_fallback_unchanged(self):
        ctl = TrueBargeInController()
        ctl.vad.wake_word_enabled = True
        ctl.vad.wake_word_phrase = "Hey Ayat"
        self.assertTrue(ctl.detect_wake_word("Hey Ayat aaj ka plan kya hai"))
        self.assertFalse(ctl.detect_wake_word("Random background speech"))


if __name__ == "__main__":
    unittest.main()
