# Fullstack-agent feature parity

Reference: [Google share link](https://share.google/AyQxV36a2kbGZa3CS) → [fullstack-agent](https://github.com/jaredrhod/fullstack-agent/tree/5bb159f47dbd6fa8f108651d0532a43aef16346b). AYAT runs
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
| fullstack-agent | Guided setup, existing data adoption, Chat/Talk/Hands shortcuts, and update diagnostics | Chat and Talk modes now route into the same Studio using `--mode=chat` and `--mode=talk`. The Qt packaging script can create both shortcuts with `-CreateDesktopShortcuts`. Talk opens the voice controls with user-triggered recording. The Hands shortcut, guided adoption and equivalent update diagnostics remain open. |

## Source trace

| Component | Inspected source | Integration boundary |
| --- | --- | --- |
| Fullstack Agent | `fullstack-agent.md` wires user identity, vault path, voice configuration, visualizer state, and independent launch modes. `start.bat`/ `start.sh` choose which processes to start. | AYAT's launch modes select existing screens in the same gateway and Python runtime. The upstream Claude Code installer requires a subscription. |
| AI Visualizer | [Pinned source](https://github.com/jaredrhod/ai-visualizer/tree/6921e1d4b06bdd4a34c5264882d5257c4d5f70fd) uses `server.py`, `core.js`, and `faces/` to translate runtime events and live audio into visual scenes. | Reuse AYAT's scene gallery and existing runtime state. The new World Monitor is another display in the same slot. |
| Backtalk | [Pinned source](https://github.com/jaredrhod/backtalk/tree/84b3a6cd321060cabb74aad6ebe794621cf99bd3) groups capture, transcription, speech and session handling under `backtalk/`. | Reuse AYAT's local speech service and foreground hold-to-talk. Streaming speech requires language-policy validation before playback. |
| AI Memory Vault | [Pinned source](https://github.com/jaredrhod/ai-memory-vault/tree/659bba9c8b351c937dd393b3042801d1ff1b502c) uses `ai-memory-vault.md` and `templates/` to organize local Markdown notes and session/project memory. | SQLite remains authoritative. Markdown export is available as a portable snapshot. |
| Barehands | [Pinned source](https://github.com/jaredrhod/barehands/tree/eb23bed2d772f9d5a24de26fb92f46c3c76d69cf) uses `stage.html` and `server.py` for a webcam-driven board and persisted scene state. | A gesture board needs an opt-in camera surface, local gesture processing, and on-device verification. |
