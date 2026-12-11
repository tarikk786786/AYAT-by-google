# AYAT Verified Capability Discovery Policy

AYAT's research engine treats search results as untrusted leads, not installable capabilities.

## Repository verification

- GitHub Search results must be public, non-archived and associated with an approved SPDX license.
- Hacker News is a community signal only. A linked GitHub repository is fetched again through the official GitHub API and must independently pass the exact same SPDX, visibility and archived checks.
- HN points and comments may influence the discovery note, but cannot replace license verification.
- Repository maintenance recency is included in the evaluation note and score. A stale repository is not silently represented as actively maintained.
- Candidate metadata is stored as a pending review record. Discovery never means installation or tool execution.

## What the license check does not prove

A repository's source-code license does not certify that every model weight, voice, dataset, transitive dependency, hosted API, SaaS service or runtime is free or compatible. AYAT records the verified repository SPDX identifier and explicitly leaves those other costs and licenses unverified until separate evaluation.

## Owner decision

A discovery remains pending until an owner decision is recorded. `approved_for_review` authorizes further technical review only; it is not permission to install software, run an MCP server, grant external access or call a hosted API.

## Safety boundary

Research HTTP requests are restricted to the existing HTTPS allowlist (`api.github.com` and `hn.algolia.com`), redirects are blocked, credentials are redacted from errors, and unverified candidate leads are skipped rather than mislabeled as open-source.
