---
name: ayat-mcp-integration
description: Register, handshake, probe, and manage local stdio/HTTP MCP servers with anti-SSRF and no-redirect protections.
domain: mcp
version: 1
license: Apache-2.0
---

# ayat-mcp-integration (v1)

## Activation Criteria
mcp, stdio, model context protocol, tool discovery

## Required Context
ayat/tools/mcp_client.py.

## Permitted Operations
- run JSON-RPC initialize + tools/list
- validate endpoints

## Forbidden Operations
- mark unprobed servers connected
- follow HTTP redirects to private IPs

## Expected Target Files
- `ayat_runtime/ayat/tools/mcp_client.py`

## Execution Instructions
Never show registered servers as connected before a live initialize/tools/list handshake succeeds.

## Validation Command
`PYTHONPATH=ayat_runtime npm run test:python`

## Failure Recovery Procedure
Cleanly close child stdio subprocesses on disconnect or shutdown.
