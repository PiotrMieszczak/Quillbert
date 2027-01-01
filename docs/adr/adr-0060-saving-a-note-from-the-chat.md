---
title: "ADR-0060: A note from the chat is one editable card, saved as an ordinary upload"
status: "Accepted"
date: "2027-01-01"
authors: "Piotr Mieszczak"
tags: ["architecture", "decision", "assistant", "memory", "ag-ui"]
supersedes: "ADR-0026 in part (the `propose_memory` tool and its two targets)"
superseded_by: ""
---

# ADR-0060: A note from the chat is one editable card, saved as an ordinary upload

## Status

Proposed | **Accepted** | Rejected | Superseded | Deprecated

## Context

- **CON-001**: [ADR-0026](adr-0026-one-assistant-claim-provenance.md) says memory is what the GM
  saves, through a planned `propose_memory` tool with a `campaign` and a `style` target. The design
  prototype had a one-click "Save to notes" instead, and #91 was left to choose.
- **CON-002**: A saved note is cited as fact in every later chat (BND-008). A reply often mixes facts
  with ideas the GM did not accept.
- **CON-003**: A reply names its sources `[S1]`, which means another source, or none, in a later chat.
- **CON-004**: An upload drops folders from a file name, so the planned `notes/<slug>.md` cannot be
  stored. Uploading the same bytes twice returns the document that is already there.

## Decision

1. **One card, two ways in.** **Save to notes** stands beside Copy under a reply and opens a card with
   the reply's text and the GM's question as its title. Quillbert opens the same card with the
   browser tool `open_note_draft` ([ADR-0037](adr-0037-ag-ui-frontend-tools.md)) when asked to
   remember something or when the GM accepts an idea. It replaces the planned `propose_memory`.
2. **Nothing is saved in one click.** The GM can trim the text first; only **Save note** sends it.
3. **Saving is the ordinary upload** of `note-<title>.md`, holding `# <title>` and the text. No note
   table and no new endpoint.
4. **The text is cleaned when the card opens.** A source label becomes its file and page, the panel's
   own marks (`[Crucible]`, `[Screen]`, "Idea:") go.
5. **Undo deletes the document and brings the card back.** A note the campaign already held has no
   Undo, since that would delete the older one.
6. **`open_page` opens a document by name**, so "open my note about the bell" works. A note is found by
   its title; the campaign's files come before the library's.
7. **The style-guide target waits** for the style guide (#192).

## Consequences

### Positive

- **POS-001**: The GM reads what will be cited as fact before it is (BND-008, AC-020).
- **POS-002**: Notes get indexing, citing, listing and deleting from the document code.

### Negative

- **NEG-001**: Keeping a whole reply takes two clicks.
- **NEG-002**: An unsaved card lives in the browser only, and a reload drops it.
- **NEG-003**: A saved note cannot be read in full or edited in the app yet (#350).

## Alternatives Considered

- **ALT-001: Save in one click, then edit.** Faster, but ideas become fact unread. Rejected.
- **ALT-002: A table for notes.** A second indexing path for the same text. Rejected.
- **ALT-003: Keep source labels as they are.** A later reply could show them as its own. Rejected.

## Implementation Notes

- **IMP-001**: `frontend/src/domains/library/model/note.ts` holds the text rules and the open cards;
  `components/NoteCard` is the button and the card.
- **IMP-002**: The button is not offered under a refusal or the intro. Talks with an NPC have their own
  "Keep in notes" ([ADR-0051](adr-0051-npc-talks.md)).
- **IMP-003**: The tool's `language` field comes first, because the model otherwise drafts in English
  for a Polish ask.

## References

- **REF-001**: #91, #350, #192
