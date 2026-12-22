---
title: "ADR-0039: The combat engine runs in Python on the server"
status: "Accepted"
date: "2026-12-22"
authors: "Piotr Mieszczak"
tags: ["architecture", "decision", "performance", "crucible"]
supersedes: ""
superseded_by: ""
---

# ADR-0039: The combat engine runs in Python on the server

## Status

Proposed | **Accepted** | Rejected | Superseded | Deprecated

## Context

- **CON-001**: [ADR-0038](adr-0038-combat-forecasting-prep-tool.md) needs a deterministic
  engine that runs 1,000 fights per forecast. #200 asked whether it fits Python on the
  2 vCPU host (`docs/deployment.md`) or needs TypeScript in the browser.
- **CON-002**: The timing spike (`backend/scripts/crucible_spike.py`): 4 level-5 PCs
  against 6 goblins and a goblin boss, all three postures, 30 forecasts of 1,000 fights.
  In the cloud dev container (Python 3.13, Xeon 2.1 GHz, 4 vCPU, one core used): median
  **0.89 s**, p95 **1.48 s** per forecast. A harder fight (2 ogres, a boss, 4 goblins)
  runs 4 to 5 rounds against 2 for the spike and costs about twice as much. Not yet
  measured on `ted106` itself.
- **CON-003**: Quillbert's AG-UI tools read what is on screen (ADR-0040), and the
  server must be able to rerun a forecast for the assistant later (#207). One engine,
  on one side, keeps the numbers the same everywhere.
- **CON-004**: The backend's domain is pure Python with import-linter rules; a second
  engine in TypeScript would duplicate every rule pack.

## Decision

**The engine is pure Python in `app/domain/combat`, run by the API in a worker thread,
one forecast per request.**

1. `POST /campaigns/{cid}/encounters/{id}/forecast` (and the unsaved-draft variant) runs
   the forecast in a thread so the event loop stays free.
2. **A cap**: one forecast at a time per GM, at most 1,000 fights and 24 combatants. A
   forecast over 5 s stops and returns what it has, with the fight count.
3. A replay is one fight from a seed: computed on demand, a few milliseconds.

## Consequences

### Positive

- **POS-001**: One implementation of every rule, tested with the rest of the domain.
- **POS-002**: The assistant and the screen get the same numbers from the same code.

### Negative

- **NEG-001**: About a second of one core per forecast on the shared host. Two GMs
  forecasting at once use both cores for that second.
- **NEG-002**: A forecast needs the network; there is no offline run in the browser.

## Alternatives Considered

### TypeScript engine in a Web Worker

- **ALT-001**: **Description**: Run fights in the browser, off the server.
- **ALT-002**: **Rejection Reason**: The server would still need an engine for the
  assistant (#207), so every pack would be written twice. The spike shows the server
  is fast enough.

### A job queue

- **ALT-003**: **Description**: Queue forecasts on the ingestion worker.
- **ALT-004**: **Rejection Reason**: A second of work does not need a queue; revisit if
  the p95 on `ted106` passes 5 s.

## Implementation Notes

- **IMP-001**: Rerun the spike on `ted106` before release and record the figures here
  in a follow-up note (it is the production host; running it needs the GM's go-ahead).
- **IMP-002**: `fight_seed(base, i)` is integer arithmetic only, so seeds do not depend
  on Python's hash randomisation.

## References

- **REF-001**: [ADR-0038](adr-0038-combat-forecasting-prep-tool.md)
- **REF-002**: [docs/deployment.md](../deployment.md) — the host
