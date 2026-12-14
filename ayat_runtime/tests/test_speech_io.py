"""Focused tests for AYAT's optional local speech adapters."""

from __future__ import annotations

import base64
import sys
import tempfile
import types
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

from ayat.config import AyatConfig
from ayat.voice.speech_io import SpeechIOService


class SpeechIOServiceTests(unittest.TestCase):
    def setUp(self) -> None:
        self.temp_dir = tempfile.TemporaryDirectory(prefix="ayat_speech_test_")
        self.root = Path(self.temp_dir.name)
        self.config = AyatConfig(
            data_dir=self.root,
            db_path=self.root / "ayat.sqlite3",
            backup_dir=self.root / "backups",
            # Force unconfigured state so this suite tests honest fallbacks,
            # regardless of what speech runtimes happen to be installed on the host.
            piper_executable="",
            piper_hinglish_model_path=None,
            piper_hindi_model_path=None,
            piper_english_model_path=None,
            piper_urdu_model_path=None,
        )
        self.service = SpeechIOService(self.config)

    def tearDown(self) -> None:
        self.temp_dir.cleanup()

    def test_status_reports_unconfigured_adapters_without_crashing(self) -> None:
        with patch.object(self.service, "_module_available", return_value=False), patch(
            "ayat.voice.speech_io.windows_voice_status",
            return_value={
                "provider": "windows_local",
                "available": False,
                "englishReady": False,
                "hindiReady": False,
                "hinglishReady": False,
                "englishVoice": None,
                "hindiVoice": None,
                "voices": [],
                "hardwarePlaybackVerified": False,
            },
        ), patch("ayat.voice.speech_io.shutil.which", return_value=None):
            status = self.service.status()
        self.assertFalse(status["sttReady"])
        self.assertFalse(status["piperExecutableAvailable"])
        self.assertFalse(status["tts"]["hinglishReady"])
        self.assertFalse(status["tts"]["hindiReady"])
        self.assertFalse(status["tts"]["urduReady"])
        self.assertFalse(status["tts"]["ready"])

    def test_transcription_rejects_invalid_language_and_audio(self) -> None:
        bad_language = self.service.transcribe_base64("YQ==", "audio/webm", "odia")
        self.assertEqual(bad_language["status"], "unsupported_language")
        bad_audio = self.service.transcribe_base64("not-base64", "audio/webm", "urdu")
        self.assertEqual(bad_audio["status"], "invalid_audio")
        bad_mime = self.service.transcribe_base64("YQ==", "application/octet-stream", "urdu")
        self.assertEqual(bad_mime["status"], "unsupported_audio_format")

    def test_transcription_reports_missing_model_without_loading_dependency(self) -> None:
        result = self.service.transcribe_base64(base64.b64encode(b"audio").decode(), "audio/webm", "hinglish")
        self.assertEqual(result["status"], "not_configured")

    def test_wav_decode_returns_mono_float_audio(self) -> None:
        import wave

        wav_path = self.root / "tone.wav"
        with wave.open(str(wav_path), "wb") as wav_file:
            wav_file.setnchannels(1)
            wav_file.setsampwidth(2)
            wav_file.setframerate(16000)
            wav_file.writeframes(b"\x00\x10" * 1600)
        audio = SpeechIOService._decode_audio_array(wav_path)
        self.assertEqual(str(audio.dtype), "float32")
        self.assertGreater(audio.size, 1000)

    def test_local_whisper_transcription_uses_language_and_returns_text(self) -> None:
        model_dir = self.root / "whisper"
        model_dir.mkdir()
        import json
        (model_dir / "model.bin").write_bytes(b"fake-model")
        (model_dir / "config.json").write_text(
            json.dumps({"lang_ids": {"hi": 0}, "suppress_ids": [], "suppress_ids_begin": []}),
            encoding="utf-8",
        )
        (model_dir / "tokenizer.json").write_text(json.dumps({"version": "1.0", "model": {"type": "BPE", "vocab": {}, "merges": []}}), encoding="utf-8")
        (model_dir / "preprocessor_config.json").write_text(json.dumps({"feature_size": 80}), encoding="utf-8")
        config = AyatConfig(
            data_dir=self.root,
            db_path=self.root / "db.sqlite3",
            backup_dir=self.root / "backups",
            whisper_model_path=model_dir,
        )
        fake_module = types.ModuleType("faster_whisper")
        test_case = self

        class FakeWhisperModel:
            def __init__(self, path: str, device: str, compute_type: str, local_files_only: bool) -> None:
                self.path = path
                self.device = device
                self.compute_type = compute_type

            def transcribe(self, audio: object, **kwargs: object):
                test_case.assertTrue(hasattr(audio, "size") or Path(str(audio)).is_file())
                test_case.assertEqual(kwargs["language"], "ur")
                return iter([SimpleNamespace(text="السلام علیکم")]), SimpleNamespace(language="ur")

        fake_module.WhisperModel = FakeWhisperModel  # type: ignore[attr-defined]
        service = SpeechIOService(config)
        import wave
        from io import BytesIO

        buffer = BytesIO()
        with wave.open(buffer, "wb") as wav_file:
            wav_file.setnchannels(1)
            wav_file.setsampwidth(2)
            wav_file.setframerate(16000)
            wav_file.writeframes(b"\x00\x10" * 1600)
        with patch.object(service, "_module_available", return_value=True), patch.dict(sys.modules, {"faster_whisper": fake_module}):
            result = service.transcribe_base64(base64.b64encode(buffer.getvalue()).decode(), "audio/wav", "urdu")
        self.assertTrue(result["ok"], result)
        self.assertEqual(result["transcript"], "السلام علیکم")
        self.assertEqual(result["recognitionLanguage"], "ur")

    def test_local_piper_synthesis_returns_wav_as_base64(self) -> None:
        model = self.root / "voice.onnx"
        model.write_bytes(b"model")
        Path(str(model) + ".json").write_text("{}", encoding="utf-8")
        executable = self.root / "piper"
        executable.write_text("", encoding="utf-8")
        config = AyatConfig(
            data_dir=self.root,
            db_path=self.root / "db.sqlite3",
            backup_dir=self.root / "backups",
            piper_executable=str(executable),
            piper_hinglish_model_path=model,
        )
        service = SpeechIOService(config)

        def fake_run(args, **kwargs):
            output_path = Path(args[args.index("--output_file") + 1])
            output_path.write_bytes(b"RIFFfake-wav")
            return SimpleNamespace(returncode=0, stdout="", stderr="")

        with patch("ayat.voice.speech_io.subprocess.run", side_effect=fake_run):
            result = service.synthesize_base64("Assalamualaikum", "hinglish")
        self.assertTrue(result["ok"], result)
        self.assertEqual(base64.b64decode(result["audioBase64"]), b"RIFFfake-wav")
        self.assertEqual(result["provider"], "piper_local")

    def test_modern_piper_module_uses_short_cli_flags(self) -> None:
        model = self.root / "voice.onnx"
        model.write_bytes(b"model")
        Path(str(model) + ".json").write_text("{}", encoding="utf-8")
        config = AyatConfig(
            data_dir=self.root,
            db_path=self.root / "db.sqlite3",
            backup_dir=self.root / "backups",
            piper_executable="piper-missing-for-test",
            piper_hinglish_model_path=model,
        )
        service = SpeechIOService(config)
        observed: dict[str, object] = {}

        def fake_run(args, **kwargs):
            observed["args"] = list(args)
            output_path = Path(args[args.index("-f") + 1])
            output_path.write_bytes(b"RIFFmodern-wav")
            return SimpleNamespace(returncode=0, stdout="", stderr="")

        with patch.object(service, "_module_available", side_effect=lambda name: name == "piper_tts"), patch(
            "ayat.voice.speech_io.shutil.which", return_value=None
        ), patch("ayat.voice.speech_io.subprocess.run", side_effect=fake_run):
            result = service.synthesize_base64("Assalamualaikum", "hinglish")
        self.assertTrue(result["ok"], result)
        args = observed["args"]
        self.assertEqual(args[1:3], ["-m", "piper_tts"])
        self.assertIn("-f", args)
        self.assertNotIn("--output_file", args)

    def test_hindi_and_hinglish_never_use_an_english_voice(self) -> None:
        # A Hindi/Hinglish reply must never be spoken with an English voice.
        # Local Piper/Windows Indian voice is preferred; the free edge-tts
        # Hindi neural voice (hi-IN-SwaraNeural) is the accepted fallback.
        # When neither is available the service must fail honestly.
        for text, lang in [("Assalamu alaikum, kaise ho?", "hinglish"), ("السلام علیکم، کیسے ہیں؟", "urdu")]:
            result = self.service.synthesize_base64(text, lang)
            if result["ok"]:
                self.assertIn(result.get("provider"), {"piper_local", "windows_local", "edge_tts"}, result)
                self.assertNotEqual(result.get("voiceName"), "Microsoft David Desktop")
                self.assertTrue(result.get("audioBase64"))
            else:
                self.assertEqual(result["status"], "not_configured")
        hindi_blocked = self.service.synthesize_base64("नमस्ते, मैं आयत हूँ।", "hindi")
        self.assertFalse(hindi_blocked["ok"])
        self.assertEqual(hindi_blocked["status"], "unsupported_language")

    def test_english_is_rejected_by_spoken_language_contract(self) -> None:
        result = self.service.synthesize_base64("Hello, I am AYAT.", "english")
        self.assertFalse(result["ok"])
        self.assertEqual(result["status"], "unsupported_language")
    def test_unsupported_languages_do_not_reach_speech_engines(self) -> None:
        for language in ("hindi", "english"):
            with self.subTest(language=language):
                result = self.service.synthesize_base64("Example", language)
                self.assertEqual(result["status"], "unsupported_language")
                transcription = self.service.transcribe_base64("AA==", "audio/wav", language)
                self.assertEqual(transcription["status"], "unsupported_language")

    def test_piper_never_falls_back_to_another_language_voice(self) -> None:
        model = self.root / "hinglish.onnx"
        model.write_bytes(b"model")
        Path(str(model) + ".json").write_text("{}", encoding="utf-8")
        executable = self.root / "piper"
        executable.write_text("", encoding="utf-8")
        config = AyatConfig(
            data_dir=self.root,
            db_path=self.root / "db.sqlite3",
            backup_dir=self.root / "backups",
            piper_executable=str(executable),
            piper_hinglish_model_path=model,
        )
        service = SpeechIOService(config)
        result = service.synthesize_base64("السلام علیکم", "urdu")
        if result["ok"]:
            # Must be the Urdu edge voice, never the Hinglish Piper model.
            self.assertEqual(result.get("provider"), "edge_tts")
        else:
            self.assertEqual(result["status"], "not_configured")


if __name__ == "__main__":
    unittest.main()
