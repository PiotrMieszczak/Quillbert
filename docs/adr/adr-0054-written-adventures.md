---
title: "ADR-0054: A written adventure is saved whole, and is cited as a plan until it is played"
status: "Accepted"
date: "2026-12-29"
authors: "Piotr Mieszczak"
tags: ["architecture", "decision", "adventures", "assistant", "ag-ui"]
supersedes: ""
superseded_by: ""
---

# ADR-0054: A written adventure is saved whole, and is cited as a plan until it is played

## Status

Proposed | **Accepted** | Rejected | Superseded | Deprecated

Extends [ADR-0034](adr-0034-marker-text-as-source.md) (saved text is a source) and
[ADR-0040](adr-0040-crucible-ag-ui-tools.md) decision 3 (a page's unsaved state reaches the
model in a fixed schema). Both stand.

## Context

- **CON-001**: An adventure is one text in many parts: hooks, ordered scenes, endings, and who is
  in it. A GM reorders and rewrites several parts before saving.
- **CON-002**: Once indexed, "Smugglers burn the ferry" reads like something that happened.
  Asked "what happened at the docks?", the assistant would report a scene nobody has played
  (BND-008).
- **CON-003**: An adventure holds secrets. What is really going on is what the assistant needs to
  help; the GM's private notes are never sent (DEC-004).
- **CON-004**: "Add a setback after the ambush" is asked in the middle of writing. The assistant
  has to see the form, not only what was saved, and may save nothing (BND-007).

## Decision

**The browser sends the whole adventure in one request, and the server rebuilds one generated
document from it, whose every heading says it is planned until the adventure is completed.**

1. **Saved whole.** `POST` and `PATCH` carry the lists as the page shows them. An item with a
   known id keeps it, any other is new, a missing one is removed, and the order sent is the order
   kept, all in one transaction. There are no routes for one scene or one hook.
2. **A plan until it is played.** A passage is read apart from its document, so each heading
   carries "(planned, not played)", and the prompt says never to report such a passage as an
   event. Setting the status to `completed` removes the mark at that save.
3. **What the assistant reads.** Background and timeline are in the source and on the screen, as
   "GM only", and never go into text for the players. The adventure's notes and a scene's GM notes
   are in neither. An NPC talked to in character never gets a written adventure as knowledge.
4. **Changes from the chat.** `edit_adventure_draft` fills the open form: scenes by their title,
   hooks by their number. It can add to a scene's GM notes but is told nothing of them. A name
   that fits no scene, or two, changes nothing. All it fills in is marked as an idea until the GM
   rewrites or saves it, and one click takes it back.
5. **The unsaved form is sent.** While the form is new or changed, the browser sends it as the
   `adventure_form` context entry, without GM notes. The server cuts it to a fixed schema and
   uses it in place of the saved record.
6. **Writing outlives the page**, as on Sessions and Crucible, so the GM and Quillbert can look at
   an NPC in between. Closing the tab and signing out ask first.

## Consequences

### Positive

- **POS-001**: One Save, one Discard, and no half-saved adventure.
- **POS-002**: The check of [ADR-0053](adr-0053-adventure-review.md) reads a written adventure as
  it reads an upload, because it is a document too.

### Negative

- **NEG-001**: Two tabs open on one adventure: the last save wins for all of it.
- **NEG-002**: The source holds the names of people and places as they were at the last save. A
  renamed NPC keeps the old name there until the adventure is saved again.
- **NEG-003**: The mark is an instruction to a model. It can still tell a planned scene as an
  event; `evals/chat_tools.py` checks that it does not.
- **NEG-004**: The form comes from the browser. A tampered page could only mislead its own GM's
  chat; it is fenced as data.

## Alternatives Considered

- **ALT-001: A route for each scene and hook.** Smaller requests, but a reorder is many of them,
  and a failure halfway leaves a story the GM never wrote. Rejected.
- **ALT-002: Index an adventure only once it is completed.** Safest for CON-002, and useless while
  preparing, which is when the GM asks. Rejected.
- **ALT-003: Keep the background out of the source.** Then the assistant suggests fixes that
  contradict the truth of the story. Rejected; notes stay the place for what it must not read.
- **ALT-004: Refuse chat changes while the form is unsaved**, as other pages do. Every second ask
  would need a save first. Rejected.

## Implementation Notes

- **IMP-001**: `app/domain/adventures/` holds the entity, its limits and the source text;
  `application/assistant/adventure_screen.py` what the assistant sees; migration `0031` the
  tables, with row level security.
- **IMP-002**: In the browser, `domains/adventure/model/desk.ts` holds what is being written and
  `editFromChat.ts` applies the tool.
- **IMP-003**: `structure` and `tags` from the first data model are not built: nothing reads them.

## References

- **REF-001**: [ADR-0026](adr-0026-one-assistant-claim-provenance.md)
- **REF-002**: [ADR-0034](adr-0034-marker-text-as-source.md)
- **REF-003**: [ADR-0040](adr-0040-crucible-ag-ui-tools.md)
- **REF-004**: [ADR-0051](adr-0051-npc-talks.md)
- **REF-005**: [ADR-0053](adr-0053-adventure-review.md)
