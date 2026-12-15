# AYAT Local Speech Setup (Hinglish and Urdu)

AYAT's Voice Lab now uses this local path:

1. Browser microphone capture with `MediaRecorder`.
2. Voice activity detection and utterance segmentation in the browser.
3. Local faster-whisper transcription in the AYAT Python runtime.
4. The existing AYAT brain / local Ollama conversation path.
5. Local Piper WAV synthesis and browser audio playback.

The local speech path does not use browser SpeechRecognition, browser SpeechSynthesis, Edge TTS, Groq, Sarvam, or another hosted speech API. No speech model or voice is downloaded automatically. Audio uploads are limited to 12 MiB, are written to a temporary file only while transcribing, and are deleted after the transcription call. Audit events store metadata (language, byte count and transcript length), not audio or transcript contents.

## 1. Install the optional local runtimes

Use the same Python environment that launches AYAT's Python runtime.

Install faster-whisper:

```powershell
python -m pip install "faster-whisper>=1.1.0"
```

Piper is an optional, separate command-line runtime. The current `piper-tts` engine is GPL-3.0-or-later; check that license against your distribution plans before installing it:

```powershell
python -m pip install "piper-tts>=1.9.0"
piper --help
```

The Piper executable must be visible on the AYAT process PATH or set explicitly through `AYAT_PIPER_EXECUTABLE`. AYAT does not install Piper or download voice weights for you.

## 2. Prepare a complete local Whisper model directory

The configured directory must contain a CTranslate2-converted faster-whisper model, not a Transformers/PyTorch checkpoint. AYAT checks for all four files below before marking STT ready:

- `model.bin`
- `config.json`
- `tokenizer.json`
- `preprocessor_config.json`

The tokenizer file is required because faster-whisper can otherwise attempt a separate tokenizer lookup from Hugging Face. A folder containing only `model.bin` is not considered ready.

Prepare or obtain the model on a connected machine, verify its provenance/license, then copy the complete folder onto the AYAT host. Test in an offline environment before relying on it.

Example destination:

`C:/AYAT/models/faster-whisper-small-ct2/`

## 3. Prepare Piper voice files

For each language, configure an existing `.onnx` voice file. Its matching sidecar must be adjacent and named `.onnx.json`.

Example local layout:

```text
C:/AYAT/models/piper/
  hi_IN-pratham-medium.onnx
  hi_IN-pratham-medium.onnx.json
  ur_PK-aegis_female-medium.onnx
  ur_PK-aegis_female-medium.onnx.json
```

The current Piper voice catalogue lists Hindi (`hi_IN`) and Urdu (`ur_PK`) voice families. Voice quality, accent and gender depend on the particular model; read each voice's `MODEL_CARD` before using or redistributing it. The Piper engine's GPL license and an individual voice's data/model license are separate questions. A Hindi voice can speak Romanized Hinglish, but code-switch pronunciation will vary by model and should be auditioned with AYAT's test phrases.

Useful upstream references:

- Piper voice catalogue: https://github.com/OHF-Voice/piper1-gpl/blob/main/docs/VOICES.md
- Piper licensing explanation: https://github.com/OHF-Voice/piper1-gpl/blob/main/docs/LICENSING.md
- faster-whisper model conversion / local-directory guidance: https://github.com/SYSTRAN/faster-whisper#model-conversion

## 4. Configure AYAT

Set these server-side environment variables on the machine running the AYAT Python runtime:

```env
DEFAULT_TTS_PROVIDER=piper_local
AYAT_WHISPER_MODEL_PATH=C:/AYAT/models/faster-whisper-small-ct2
AYAT_WHISPER_DEVICE=cpu
AYAT_WHISPER_COMPUTE_TYPE=int8
AYAT_PIPER_EXECUTABLE=piper
AYAT_PIPER_HINGLISH_MODEL_PATH=C:/AYAT/models/piper/hi_IN-pratham-medium.onnx
AYAT_PIPER_URDU_MODEL_PATH=C:/AYAT/models/piper/ur_PK-aegis_female-medium.onnx
```

Restart the AYAT Python runtime after changing environment variables. Open Voice Lab and use **Probe Voice Daemon**. STT and TTS are shown as **READY** only when the Python package, complete local model files, Piper executable and relevant voice model are actually present.

The TTS test buttons exercise local Piper for the selected Hinglish or Urdu phrase. Voice conversation starts only after the user explicitly grants microphone access and presses **Start Voice Conversation**.

## 5. Current boundaries

- Hinglish transcription is pinned to Whisper's Hindi language code with a prompt asking for Romanized/code-switched output. Whisper may still return Devanagari or normalize English words differently.
- The wake phrase setting is a local transcript gate: AYAT ignores an utterance unless the configured phrase appears in the local Whisper transcript. This is not a separate neural always-on keyword detector.
- Browser MediaRecorder performs capture/VAD and uploads the completed utterance to the Python runtime. This is not the Windows-native WASAPI capture path.
- The audio player uses the browser's normal audio playback device; selecting a specific output device requires browser support for `HTMLMediaElement.setSinkId`.
- True end-to-end microphone, speaker, echo cancellation, barge-in latency and pronunciation still need testing on the target Windows machine and its actual audio hardware.
- If a model or executable is missing, AYAT reports `not_configured`; it does not silently switch to a paid or cloud service.
