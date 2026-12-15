# Fullstack-agent feature parity

Reference: [fullstack-agent](https://github.com/jaredrhod/fullstack-agent). AYAT runs
through its existing Python runtime and SQLite memory. This implementation uses
original AYAT code, artwork, and styles. It includes no upstream installer, asset,
or runtime dependency.

| Reference | Capability | AYAT status |
| --- | --- | --- |
| [AI Visualizer](https://github.com/jaredrhod/ai-visualizer) | Circuit board, radial spectrum, glyph portrait, neural map, live state and audio, fullscreen presentation | Four original scenes in Command Center → Scene gallery, with cinema mode, persisted scene choice, reduced motion, and limited sampling in low-power mode. Expand to cinema with the gallery control. |
| AI Visualizer | Circuit flythrough, scene gallery extensions, thinking sounds, stream/OBS views | Pending. The current cinema view expands the built-in scene. |
| [Backtalk](https://github.com/jaredrhod/backtalk) | Hold to record, release to send, use the same conversation and runtime | Added foreground pointer and keyboard hold-to-talk. Command Center speaks only the completed reply from its own request. Stop cancels the turn and stops active local playback. Physical audio acceptance is separate. |
| Backtalk | Sentence-streamed playback, global key, hands-free shortcuts, session resume, pace, voice approval, music ducking | AYAT has separate voice, session, and approval controls. Parity for these specific interactions is pending. Keep AYAT's approval rules for consequential actions. |
| [AI Memory Vault](https://github.com/jaredrhod/ai-memory-vault) | Portable, inspectable Markdown memory | Memory Center exports a Markdown snapshot from the same SQLite-backed API as JSON. The snapshot is portable and does not create a second store. |
| AI Memory Vault | Daily notes, project vaults, profile evolution, recurring jobs, and a vault index | AYAT has memory, scheduling, and daily intelligence surfaces. Markdown round-trip, daily vault notes, and the full vault workflow are pending. |
| [Barehands](https://github.com/jaredrhod/barehands) | Webcam gestures for notes, images, 3D objects, presentation, and a recording/stream overlay | Pending. This requires a separate opt-in camera mode, local tracking, and Windows hardware checks. |
| fullstack-agent | Guided setup, existing data adoption, Chat/Talk/Hands shortcuts, and update diagnostics | AYAT has its own launcher and upgrade workflow. Equivalent setup and shortcuts are pending. |
