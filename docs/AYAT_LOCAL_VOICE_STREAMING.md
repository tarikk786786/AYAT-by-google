# AYAT Local Ollama Live Token Streaming

AYAT's local Ollama adapter uses the `/api/chat` endpoint in two modes:

- Non-streaming requests use Ollama's ordinary JSON response. This remains the path for task planning and internal calls that do not need incremental output.
- Conversation/voice requests that provide an `on_chunk` callback use Ollama's newline-delimited JSON response stream (`stream: true`). Each assistant message content delta is passed directly to the existing AYAT brain/daemon stream callback as it arrives.

The adapter collects the same deltas into the final assistant reply and records prompt/evaluation token counts from Ollama's final `done` frame when supplied. It rejects malformed frames, provider error frames, and streams that end without a final frame.

When a cancellation event is supplied, the adapter requests streaming even without a UI chunk callback so it can check cancellation between received frames. With voice output, the existing barge-in controller sets that cancellation event; the local LLM stream then stops forwarding subsequent chunks. Cancellation during a network read is observed on the next received frame or socket timeout, so this is not a hard real-time guarantee.

## Verification boundary

The backend regression suite uses a local HTTP test server to verify incremental NDJSON handling, final response aggregation, usage metadata and cancellation after the first frame. Actual end-to-end microphone, speaker, acoustic echo and Windows WASAPI testing still requires AYAT running on a Windows machine with audio hardware. Token streaming does not by itself turn on microphone capture or TTS playback.
