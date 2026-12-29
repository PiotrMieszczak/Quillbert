---
title: "ADR-0055: A new adventure is drafted as one outline, in one call, on one card"
status: "Accepted"
date: "2026-12-29"
authors: "Piotr Mieszczak"
tags: ["architecture", "decision", "adventures", "assistant", "ag-ui"]
supersedes: ""
superseded_by: ""
---

# ADR-0055: A new adventure is drafted as one outline, in one call, on one card

## Status

Proposed | **Accepted** | Rejected | Superseded | Deprecated

Extends [ADR-0037](adr-0037-ag-ui-frontend-tools.md) (drafts the GM accepts) and
[ADR-0054](adr-0054-written-adventures.md) (an adventure is saved whole). Both stand.

## Context

- **CON-001**: An adventure is an outline first: premise, truth, hooks, scenes, endings. Its parts
  only work together, so drafting them one by one gives pieces that do not fit.
- **CON-002**: The chat model stops after the first of several calls (ADR-0048).
- **CON-003**: An adventure names people, factions and places. Some exist, some do not, and a
  second Brannoc made by mistake splits everything written about the first.
- **CON-004**: Hooks and scenes each rest on something else: one on a passage, the next on nothing.
  One source for the whole list would let an invention read as fact (BND-008).

## Decision

**`open_adventure_draft` carries the whole outline in one call; the browser shows it as one card and
matches its names to the campaign's records.**

1. **Questions first.** With no subject given, the assistant asks at most three questions in one
   message. With one given, it drafts at once and chooses the rest itself. The call opens with the
   GM's own words on the subject and their language: asked to copy them, the model drafts less
   often from nothing.
2. **An outline, not a text.** The draft has no read-aloud text and no GM notes. Those are
   written scene by scene with `edit_adventure_draft`, once the GM has kept the outline.
3. **A source for each part.** Premise, background, timeline, and every hook and scene name their own
   passages or show as an idea. Title, endings and levels are always ideas.
4. **Names are matched, never guessed.** An exact name is linked. A name nobody has is listed as "not
   in the campaign yet": an NPC or a place gets a button that asks for its own draft in the chat, a
   faction a link to its form. A name two records share is left for the GM.
5. **Create, Edit on page, Discard.** Create is the ordinary `POST`. Edit on page opens it as the
   page's one new adventure, never over one the GM is writing, and from then on only the page
   creates it.
6. **Player characters are marked** in the list of characters the model reads, so a hook can be about
   one of them.

## Consequences

### Positive

- **POS-001**: The GM judges a whole story at once and throws it away with one click.
- **POS-002**: No NPC, place or faction is created as a side effect.

### Negative

- **NEG-001**: The call is long, so the reply's ceiling rises from 3000 to 8000 tokens for
  every chat turn. It is a ceiling: other replies cost what they did.
- **NEG-002**: The assistant cannot see a card that is still open. To change a draft from the chat, the
  GM creates it or opens it on the page first; the chat says so.
- **NEG-003**: That no step hangs on a single clue is an instruction to a model.
  `evals/adventure_draft.py` prints whole drafts to check by hand.

## Alternatives Considered

- **ALT-001: Draft straight into the page's form.** It would fill the page while the GM is somewhere
  else, and replace the choice to keep it. Rejected.
- **ALT-002: One call for each scene.** Rejected by CON-002.
- **ALT-003: Create missing NPCs along with the adventure.** One click would then save records nobody
  read. Rejected.

## Implementation Notes

- **IMP-001**: `domains/adventure/model/draftFromChat.ts` checks the call and matches names;
  `AdventureDraftCard.tsx` shows it.

## References

- **REF-001**: [ADR-0026](adr-0026-one-assistant-claim-provenance.md)
- **REF-002**: [ADR-0037](adr-0037-ag-ui-frontend-tools.md)
- **REF-003**: [ADR-0048](adr-0048-record-connections.md)
- **REF-004**: [ADR-0054](adr-0054-written-adventures.md)
