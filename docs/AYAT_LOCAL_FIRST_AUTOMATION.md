# AYAT Local-First Task Automation

## What this adds

AYAT's Python runtime can now use a local Ollama model as its default LLM provider. The task worker asks the unified AYAT brain to produce a bounded plan, validates every proposed tool and argument against the live registry, and executes only enabled tools marked `live_verified` and `read_only`.

A task is marked completed only when every planned tool returns both `ok: true` and `verified: true`. Unsupported tasks, invalid plans, missing local models, tool failures, and unverified results remain failed or blocked; AYAT does not substitute an unrelated health check or invent progress.

The deterministic planner currently handles unambiguous system-health, memory-search, and research/discovery tasks without an LLM call. Other objectives require a working local model.

## Windows setup

1. Install the Ollama desktop application from the official download page: https://ollama.com/download
2. Open PowerShell and pull the default model:

   ```powershell
   ollama pull qwen2.5:3b
   ollama list
   ```

3. Keep the local Ollama service running. Its default API listens on `http://127.0.0.1:11434`.
4. Configure AYAT's server environment (the same values are shown in `.env.example`):

   ```env
   AYAT_OLLAMA_ENABLED=true
   AYAT_OLLAMA_BASE_URL=http://127.0.0.1:11434
   AYAT_OLLAMA_MODEL=qwen2.5:3b
   AYAT_LOCAL_ONLY_MODE=true
   DEFAULT_LLM_PROVIDER=ollama
   DEFAULT_LLM_MODEL=qwen2.5:3b
   ```

5. Start AYAT using the existing project setup. The Python runtime will route inference to Ollama locally; no cloud LLM API key is needed for this mode.

## Privacy and safety defaults

- `AYAT_LOCAL_ONLY_MODE=true` is the default. Gemini, OpenRouter, and other remote provider credentials are ignored by the Python LLM router in this mode.
- Ollama URLs are restricted to explicit loopback hosts (`127.0.0.1`, `localhost`, or `::1`). Remote HTTP endpoints, redirects, and private-network endpoints are not accepted as Ollama targets.
- The planner receives only the enabled, live-verified, read-only tool manifest. It cannot propose shell, desktop, publishing, external messaging, irreversible, or admin actions.
- A plan is limited to five steps. Each tool name, required argument, JSON value type, and undeclared argument is validated before execution.
- A local model must already be installed. AYAT does not silently download weights or start a remote inference service.
- To deliberately permit remote providers, set `AYAT_LOCAL_ONLY_MODE=false` and configure only providers whose terms and costs you have reviewed. This is not the default.

## Current scope boundary

This is the safe autonomous-planning foundation, not unrestricted autonomous computer control. Plans can only use the registered read-only tools. Consequential operations still require the existing Control Plane and owner approval flows; the next implementation stage should build approval-aware plans, capability discovery/install staging, and end-to-end Windows audio/desktop verification.
