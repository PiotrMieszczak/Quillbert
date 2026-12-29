---
title: "ADR-0045: The Crucible view sends an out-of-date forecast, marked"
status: "Accepted"
date: "2026-12-29"
authors: "Piotr Mieszczak"
tags: ["architecture", "decision", "assistant", "ag-ui", "crucible"]
supersedes: ""
superseded_by: ""
---

# ADR-0045: The Crucible view sends an out-of-date forecast, marked

## Status

Proposed | **Accepted** | Rejected | Superseded | Deprecated

Adds two fields to the view of [ADR-0040](adr-0040-crucible-ag-ui-tools.md) decision 3.
ADR-0040 stands.

## Context

- **CON-001**: The page keeps showing a forecast after the setup changes, under a note that
  it is out of date. The view dropped it without saying so, and Quillbert told the GM that
  nothing had run (#302).
- **CON-002**: Quillbert may quote only the engine's numbers (ADR-0040 decision 4), and
  numbers for another setup must not pass as this one's.
- **CON-003**: The same setup and seed always give the same results (ADR-0038).

## Decision

**The view describes what is on screen, out-of-date results included.**

1. **`stale` and `ranPosture`** join the forecast. The server reads `stale` only as `true`
   and `ranPosture` only as a known posture, and writes one line saying that the results
   are for the earlier setup.
2. **No forecast is said in words**: the prompt gets a line that this setup has not been
   run, so silence is never read as an answer.
3. **Going back to a setup that ran brings its own results back.** The browser keeps the
   last 20 until the campaign changes or the page reloads. Nothing is stored.

## Consequences

### Positive

- **POS-001**: The reply agrees with the page the first time the GM asks.

### Negative

- **NEG-001**: The model is trusted to repeat that the numbers are for the earlier setup.
- **NEG-002**: Only the posture of the earlier setup is named, not which fighter changed.
- **NEG-003**: A reload still loses results until forecast history (#209).

## Alternatives Considered

- **ALT-001: Rerun by itself when the setup changes.** Every edit would hold a server
  thread for up to 5 s (ADR-0039). Rejected.

## Implementation Notes

- **IMP-001**: `crucibleView` and `resultsOf` in `domains/crucible/model/store.ts`;
  `crucible_screen` in `app/application/assistant/tools.py`.

## References

- **REF-001**: [ADR-0040](adr-0040-crucible-ag-ui-tools.md)
- **REF-002**: [ADR-0038](adr-0038-combat-forecasting-prep-tool.md)
