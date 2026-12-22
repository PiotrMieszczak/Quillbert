---
title: "ADR-0040: Quillbert drives Crucible over AG-UI and reads its view as context"
status: "Accepted"
date: "2026-12-22"
authors: "Piotr Mieszczak"
tags: ["architecture", "decision", "assistant", "tools", "ag-ui", "crucible"]
supersedes: ""
superseded_by: ""
---

# ADR-0040: Quillbert drives Crucible over AG-UI and reads its view as context

## Status

Proposed | **Accepted** | Rejected | Superseded | Deprecated

Extends [ADR-0037](adr-0037-ag-ui-frontend-tools.md) with four UI tools, and the server
starts reading one AG-UI `context` entry, the Crucible view. ADR-0037 stands.

## Context

- **CON-001**: Every page must work through AG-UI, with Quillbert asking before anything
  is saved (project rule, 2026-12-21). Crucible is a page.
- **CON-002**: ADR-0037 decision 3: a UI tool call ends the run, and its result is not
  fed back. So Quillbert can press Run but cannot see the odds that come out.
- **CON-003**: The server ignores client `context` today (`docs/api-contract.md`). The
  GM's next question ("how did it go?") is about what is on screen.
- **CON-004**: `context` is the client's claim, like `tools` (ADR-0037 CON-005). Free
  text from the browser in the prompt would let the page write prompt text.

## Decision

**Four Crucible UI tools join the allowlist, and the server reads one structured
`context` entry describing the Crucible view.**

1. **Tools** (names from the client, schemas from the server, as ADR-0037):
   `open_encounter_draft` (party, foes by name or quick stat line, posture; opens setup
   unsaved), `set_posture`, `run_forecast`, `open_replay` (a kept fight or a seed).
   None writes. Save stays the GM's click. None acts over unsaved edits.
2. **Foes from the chat**: a name that matches a cast NPC uses that NPC's values; any
   other gets a quick stat line marked as an idea (BND-008).
3. **Context**: the panel sends `{"description": "crucible_view", "value": <JSON>}` when
   Crucible is open. The server parses it against a fixed schema (encounter name, sides
   by name, posture, outcome counts, median rounds, kept fights, Not modelled) and drops
   anything else. It reaches the prompt as data labelled "on the GM's screen", never as
   instructions, and is not a citation source.
4. **Numbers are the engine's.** Quillbert may quote the counts from the view; it may
   not invent any (ADR-0038 decision 2).

## Consequences

### Positive

- **POS-001**: The GM can build, run and read an encounter from the chat, and every step
  shows on screen before anything is saved.
- **POS-002**: No tool-result loop is needed (#168 stays separate).

### Negative

- **NEG-001**: The view is the browser's claim. A tampered view can make Quillbert talk
  about numbers the engine did not produce, for that GM only. Acceptable: it is the GM's
  own screen, and it changes no data.
- **NEG-002**: The prompt grows by four tool schemas and one context block, which
  changes the prompt version.

## Alternatives Considered

### Server-run simulate tool now

- **ALT-001**: **Description**: `simulate_encounter` runs the engine on the server and
  answers in the same turn (#207).
- **ALT-002**: **Rejection Reason**: Needs a tool-result step in the turn; it stays in
  #207. This ADR is the smaller step that serves the slice.

## Implementation Notes

- **IMP-001**: Allowlist and context schema in `app/application/assistant/tools.py`;
  tool schemas and the context wording in the Gateway adapter's prompts.
- **IMP-002**: A test asserts that a context entry with any other description, or extra
  keys, never reaches the request.

## References

- **REF-001**: [ADR-0037](adr-0037-ag-ui-frontend-tools.md)
- **REF-002**: [ADR-0038](adr-0038-combat-forecasting-prep-tool.md)
- **REF-003**: [AG-UI context](https://docs.ag-ui.com/concepts/messages)
