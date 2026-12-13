# AYAT Local Speech I/O

AYAT's local speech adapter is optional and never downloads model weights or falls back to paid/cloud speech services.

## Configure Faster-Whisper (STT)

- Install the optional packages from `ayat_runtime/requirements.txt` in the local Python environment.
- Set `AYAT_WHISPER_MODEL_PATH` to an existing CTranslate2 Faster-Whisper model directory.
- Set `AYAT_WHISPER_DEVICE` to `cpu`, `cuda`, or `auto`; the default is CPU with INT8 compute.
- Hinglish and Hindi use Whisper's Hindi recognition code (`hi`); English uses `en`; Urdu uses `ur`.

## Configure Piper (TTS)

- Install the Piper CLI separately and set `AYAT_PIPER_EXECUTABLE` if it is not on PATH.
- Set `AYAT_PIPER_HINGLISH_MODEL_PATH` and `AYAT_PIPER_URDU_MODEL_PATH` to the corresponding local ONNX voice files.
- Each voice requires its adjacent `.onnx.json` sidecar.
- AYAT never substitutes an Urdu voice for Hinglish or vice versa.
- On Windows, English companion speech may use the installed local Indian female voice Microsoft Heera. Hindi and Hinglish are not spoken with that English voice.

## Readiness and verification

`speech.status` reports installed dependencies, configured model paths and per-language readiness. Transcription accepts base64 WebM, OGG, WAV, MP3, MP4, AAC or FLAC up to 12 MiB decoded. Synthesis accepts up to 2,000 characters and returns WAV audio as base64.

A configured path is not proof that the model works. AYAT loads Faster-Whisper lazily and reports load/inference errors without claiming readiness. AYAT decodes local audio itself before transcription so Faster-Whisper can run with PyAV builds that no longer accept `metadata_errors`.

Piper readiness requires a local executable or the `piper-tts` module plus a language-specific `.onnx` voice and `.onnx.json` sidecar. Do not enable a voice until its model card, dataset license and fine-tune chain have been reviewed. Hindi Piper voices currently published for `hi_IN` use non-commercial or otherwise restricted dataset terms, so AYAT does not silently install them.

Physical microphone capture, speaker playback, model quality and Windows audio-device acceptance must still be tested on the target Windows host.
