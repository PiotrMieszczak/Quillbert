---
title: "ADR-0046: Quillbert knows the open page and record, read by the server from an id"
status: "Accepted"
date: "2026-12-29"
authors: "Piotr Mieszczak"
tags: ["architecture", "decision", "assistant", "ag-ui", "context"]
supersedes: ""
superseded_by: ""
---

# ADR-0046: Quillbert knows the open page and record, read by the server from an id

## Status

Proposed | **Accepted** | Rejected | Superseded | Deprecated

Extends [ADR-0040](adr-0040-crucible-ag-ui-tools.md) decision 3 from Crucible to every
campaign page, and adds one tool to [ADR-0037](adr-0037-ag-ui-frontend-tools.md). Both stand.

## Context

- **CON-001**: The GM expects Quillbert to know what is on screen, on every page (Piotr,
  2026-12-28). Only Crucible said anything about itself.
- **CON-002**: Browser text in the prompt lets the page write prompt text (ADR-0040
  CON-004). Crucible has to send its numbers, since they are never stored; other pages show
  saved records.
- **CON-003**: GM notes stay out of the prompt unless asked for (DEC-004), and a record
  must come from the GM's own campaign (BND-003).
- **CON-004**: A reply marks what is a cited fact and what is an idea (BND-008). A record on
  screen is neither a passage nor an idea.

## Decision

**The browser says which page and record are open; the server reads the record.**

1. **`screen_view`** carries the page, the record's id, the selected marker, whether a new
   record is being written, whether there are unsaved changes, and a filter from a known
   list. No names, no text.
2. **The server reads the record** from the campaign of the request and adds its saved
   fields, without GM notes, to the last user message. With none open it adds the names the
   page lists. Fields are cut at 2,000 characters and a session log at 8,000.
3. **It is data**, fenced like a source, and citation-shaped text in it is defused.
4. **Unsaved writing is not sent.** The prompt says it exists.
5. **`[Screen]`** marks a paragraph that rests on it. The server resolves no Source label
   there, and the panel shows *From your screen*.
6. **`open_page`** shows a page, or a record on it by exact name. It saves nothing, leaves
   unsaved changes alone, and opens nothing when no record or several have the name.

## Consequences

### Positive

- **POS-001**: "This NPC" works, and the reply says it came from the page.
- **POS-002**: A tampered view can only name another record the GM already owns.

### Negative

- **NEG-001**: Every message carries the open record, up to a few thousand tokens for a long
  one, and those bytes are never cached.
- **NEG-002**: The end of a very long log or field is not seen.
- **NEG-003**: The mark is the model's; nothing checks that such a paragraph matches the
  record.

## Alternatives Considered

- **ALT-001: The browser sends the page's text.** Simpler, and it would include unsaved
  writing, but it is CON-002. Rejected.
- **ALT-002: A `get_character` tool the model calls.** It needs a tool loop, and a call
  before every "this". #167 keeps it for records that are not open.

## Implementation Notes

- **IMP-001**: `lib/screenView.ts` (each workspace page calls `useScreenView`),
  `app/openPage.ts`, and `app/application/assistant/screen.py`.
- **IMP-002**: A new workspace page must call `useScreenView` and be added to `_PAGES`.

## References

- **REF-001**: [ADR-0037](adr-0037-ag-ui-frontend-tools.md)
- **REF-002**: [ADR-0040](adr-0040-crucible-ag-ui-tools.md)
- **REF-003**: [ADR-0026](adr-0026-one-assistant-claim-provenance.md)
