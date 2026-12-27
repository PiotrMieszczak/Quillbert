---
title: "ADR-0041: Quillbert opens maps and fills in a marker's link"
status: "Accepted"
date: "2026-12-27"
authors: "Piotr Mieszczak"
tags: ["architecture", "decision", "assistant", "tools", "ag-ui", "maps"]
supersedes: ""
superseded_by: ""
---

# ADR-0041: Quillbert opens maps and fills in a marker's link

## Status

Proposed | **Accepted** | Rejected | Superseded | Deprecated

Adds two UI tools to the list of [ADR-0037](adr-0037-ag-ui-frontend-tools.md).
ADR-0011, ADR-0032 and ADR-0037 stand.

## Context

- **CON-001**: Every page must also work through AG-UI, so Quillbert can drive it for the
  GM. Maps had no tool.
- **CON-002**: The tools so far draft new records, drive Crucible, or change only the
  screen. Linking a marker edits a record that already exists, which no tool did.
- **CON-003**: No tool writes to the campaign (ADR-0011, BND-007). ADR-0032 decision 7
  says only the GM edits markers.

## Decision

**Two tools join the allowlist. `open_map` shows a map, with a marker selected when named.
`link_marker` opens a marker and fills in "Links to" in its form; the GM presses Save.**

1. **A tool may fill the form of an existing record, never save it.** The filled field is
   an unsaved edit like one the GM typed. Close drops it.
2. **Names, never ids.** The model names a map, a marker and a record. The browser matches
   each by exact name, ignoring case. No match, or more than one, changes nothing and the
   chat says why.
3. **Never over unsaved work.** While the marker form holds unsaved edits, both tools
   change nothing and say so (ADR-0037 decision 6).
4. **What the model sees.** When either tool is offered, the turn lists the campaign's
   maps with their marker titles ("Existing maps"), up to 200 of each. GM notes are never
   in it (DEC-004), and it is not a source to cite.

## Consequences

### Positive

- **POS-001**: Maps work from the chat, and the GM still commits every change.
- **POS-002**: Decision 1 is the pattern for other edits to saved records, one named tool
  at a time.

### Negative

- **NEG-001**: Markers often keep the title "New marker", and a repeated title cannot be
  linked from the chat until the GM renames one.
- **NEG-002**: Faction names are not listed to the model, so it can only use the name as
  the GM wrote it.
- **NEG-003**: The prompt grows by two schemas and one list, which changes the prompt
  version.

## Alternatives Considered

- **ALT-001: A card in the chat with a Save button.** It would repeat a form the marker
  panel already has, away from the map that gives it meaning. Rejected.
- **ALT-002: One general "edit record" tool.** Any field of any record from one schema is
  hard to check and hard to describe to the model. Rejected.

## Implementation Notes

- **IMP-001**: Allowlist in `app/application/assistant/tools.py`, schemas in the Gateway
  adapter's prompts, the browser's side in `domains/maps/model/fromChat.ts`.

## References

- **REF-001**: [ADR-0037](adr-0037-ag-ui-frontend-tools.md), the tool mechanism
- **REF-002**: [ADR-0011](adr-0011-assistant-tools.md), the proposal rule this keeps
- **REF-003**: [ADR-0032](adr-0032-gm-reference-atlas.md), maps and markers
