---
name: ayat-frontend-development
description: Build accessible, responsive React 19 + TypeScript screens wired exclusively to real runtime endpoints.
domain: frontend
version: 1
license: Apache-2.0
---

# ayat-frontend-development (v1)

## Activation Criteria
frontend, react, screen, component, typescript

## Required Context
src/App.tsx, src/lib/ayatClient.ts, src/types/ayat.ts.

## Permitted Operations
- edit src/
- run vite build & tsc
- verify headless UI

## Forbidden Operations
- hardcoded mock arrays
- unwired UI buttons
- window.alert

## Expected Target Files
- `src/App.tsx`
- `src/lib/ayatClient.ts`
- `src/screens/`

## Execution Instructions
Use typed client helpers, explicit loading/empty/error states, RTL-safe logical spacing, and verify with TypeScript + headless Playwright.

## Validation Command
`npm run lint && npm run build`

## Failure Recovery Procedure
Revert broken JSX component via snapshot if TypeScript check fails.
