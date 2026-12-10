# AYAT Studio — Security Policy & Verified Safeguards

## Core Security Controls

1. **Zero Browser Secrets**: Provider API keys and tokens are read strictly from server-side `process.env`. No secret is ever embedded in frontend bundles, returned by API routes, written to `localStorage`, or committed to Git.
2. **Secret Redaction**: `redactSecrets()` strips common API key/token patterns (`sk-`, `ghp_`, `github_pat_`, `nvapi-`, `hf_`, `gsk_`, `vcp_`, `AIza`, `AQ.`, `Bearer`) before error messages or audit logs are emitted.
3. **Consequential Action Approval Gate**: Sending messages/emails, deleting memory, desktop window actions, device revocation, applying updates, and emergency locks require explicit user confirmation via `ApprovalModal`.
4. **Probe URL Validation**: `/api/gateway/probe` restricts Mode A strictly to local loopback and restricts Mode B to an allowlisted public HTTPS relay origin, blocking link-local metadata and private LAN ranges.
5. **Rate Limiting & Headers**: Gateway `/api/*` endpoints apply per-IP rate limiting (60 req/min), `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, and `Permissions-Policy: microphone=(self), camera=()`.
6. **Honest Preview Boundaries**: Mode C (`DISCONNECTED` + `SAMPLE`) never executes OS commands, shell scripts, or external account writes.
