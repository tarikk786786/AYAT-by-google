# AYAT Integration Gateway — API Contract

## Endpoints

- `GET /api/gateway/health`
  - Returns gateway status, runtime environment (`cloud_preview` vs `local_host`), configured provider counts, and honest local-host connectivity notice.
- `POST /api/gateway/probe`
  - Body: `{ "url": "http://127.0.0.1:8000", "mode": "local" | "paired_remote" }`
  - Mode A allows loopback `http://127.0.0.1:<port>` or `http://localhost:<port>` only (and honestly returns `disconnected` inside cloud preview containers).
  - Mode B requires public `https://` matching server `AYAT_PAIRED_RELAY_URL`, blocking private/loopback/metadata IPs.
- `GET /api/gateway/events`
  - Server-Sent Events stream emitting `CanonicalEventEnvelope` (`eventId`, `timestamp`, `sessionId`, `taskId`, `source`, `type`, `schemaVersion: "1.0"`, `correlationId`, `payload`).
- `GET /api/providers`
  - Returns the unified provider registry with boolean `configuredInEnv` flags, pricing tier, limits, priority, and cached health state. Never returns raw secrets.
- `POST /api/providers/:id/test`
  - Executes a live, read-only official API connectivity check on the server using `process.env` credentials (15s cache, 7s timeout). Returns `not_configured` if the secret is unset.
- `POST /api/providers/route`
  - Evaluates capability-based routing (`llm`, `stt`, `tts`, `vad`, `vision`, `embeddings`, `developer_platform`) returning primary provider, failover chain, and rationale.
- `POST /api/gateway/validate-config`
  - Validates Silero VAD parameters and enforces the mandatory Hinglish/Urdu spoken-language contract.
