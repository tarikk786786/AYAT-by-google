# AYAT browser voice conversation

The Voice Lab browser path is a conversation loop, not only a microphone-level visualiser:

1. The owner grants microphone permission and starts Voice Conversation.
2. Browser speech recognition listens in the selected spoken language (Hinglish: `hi-IN`; Urdu: `ur-PK`).
3. Final transcript text is sent to the existing `/api/chat/stream` endpoint and the Python AYAT brain.
4. The assistant reply is played through the browser's speech synthesis engine.
5. After playback, recognition resumes while the voice session remains enabled.

## Browser requirements

- Current Chrome or Edge.
- HTTPS or localhost for microphone capture.
- Microphone permission.
- Browser speech recognition and speech synthesis support.
- An available AYAT LLM provider or reachable local model for intelligent replies.

Browser speech recognition is browser-managed and may require internet. It is a preview/fallback path; it is not an offline or open-source STT engine. For fully local/offline recognition and the native Windows audio-device pipeline, run AYAT Mode A on the Windows machine with the local Faster-Whisper/Piper or configured local voice stack.

## Failure reporting

The UI must distinguish microphone permission/device failures, browser recognition service failures, AI brain/provider failures and speech output failures. The voice state indicators are read-only and must reflect real events; they cannot be manually set to imply a working microphone or TTS engine.
