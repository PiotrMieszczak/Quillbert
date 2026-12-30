---
title: "ADR-0059: End-to-end tests drive the real app with a scripted model"
status: "Accepted"
date: "2026-12-30"
authors: "Piotr Mieszczak"
tags: ["architecture", "decision", "testing", "ci"]
supersedes: ""
superseded_by: ""
---

# ADR-0059: End-to-end tests drive the real app with a scripted model

## Status

Proposed | **Accepted** | Rejected | Superseded | Deprecated

## Context

- **CON-001**: Unit and HTTP tests cover each side alone. Nothing checked that the browser, the API,
  the worker and the database work together.
- **CON-002**: A real model answers differently each time and costs money. The repository is public,
  so CI on a fork's pull request has no secrets.
- **CON-003**: Quillbert's tools run in the browser (ADR-0037), so only a browser test sees that a
  draft saves nothing until the GM clicks (BND-007).

## Decision

1. **Real wherever we own the code.** Playwright drives the built frontend, the real backend with its
   ingestion worker, and a Postgres with pgvector built by our migrations.
2. **Stand-ins for what we call.** Supabase Auth, the chat model, the embedder and the image model.
   They live in `backend/tests/e2e`, never in `app/`, and go in through `build_use_cases`.
3. **Each test scripts the model.** It names the question, the reply and the tool calls. An unscripted
   question, or a tool the turn does not offer, fails the turn.
4. **Every test has its own GM and campaign**, so tests run side by side and nothing is cleaned up.
5. **CI runs them on every pull request and before every release**, in Chromium.

## Consequences

### Positive

- **POS-001**: A break between frontend, API and database stops a release before it migrates.
- **POS-002**: Runs need no key, cost nothing and give the same answer each time.

### Negative

- **NEG-001**: The tests say nothing about the real model's answers; the evals do that.
- **NEG-002**: Real Supabase sign-in, Google included, stays unchecked. The stand-in can drift from it.

## Alternatives Considered

- **ALT-001: Mock the API in the browser.** Faster, but misses the seam the tests are for. Rejected.
- **ALT-002: In-memory storage instead of Postgres.** No migrations, no real search. Rejected.
- **ALT-003: Run against a hosted Supabase project and a real model.** Needs secrets, costs money and
  fails at random. Rejected.

## Implementation Notes

- **IMP-001**: `backend/tests/e2e/app.py` builds the app and refuses a database that is not on this
  machine.
- **IMP-002**: `frontend/playwright.config.ts` starts both apps; `frontend/tests/e2e/gm.ts` holds what
  a GM does. Test files end in `.e2e.ts`, which Vitest does not pick up.
- **IMP-003**: How to run them: [backend/README.md](../../backend/README.md#run-the-end-to-end-tests).

## References

- **REF-001**: #345, #344
