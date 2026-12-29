---
title: "ADR-0051: The GM talks with an NPC in character, in a talk kept with that NPC"
status: "Accepted"
date: "2026-12-29"
authors: "Piotr Mieszczak"
tags: ["architecture", "decision", "assistant", "prompts", "data-model", "ag-ui"]
supersedes: ""
superseded_by: ""
---

# ADR-0051: The GM talks with an NPC in character, in a talk kept with that NPC

## Status

Proposed | **Accepted** | Rejected | Superseded | Deprecated

Builds the in-character surface that [ADR-0012](adr-0012-two-ai-modes.md) planned and
[ADR-0026](adr-0026-one-assistant-claim-provenance.md) kept. Adds one UI tool to the list of
[ADR-0037](adr-0037-ag-ui-frontend-tools.md). ADR-0011, ADR-0019 and ADR-0024 stand.

## Context

- **CON-001**: Played in the ordinary chat (v1.14.1), every NPC line was marked *Idea*,
  because the quillbert profile marks each invented paragraph (ADR-0026 decision 3).
- **CON-002**: The model saw only "name, role" of each character, so NPCs sounded alike.
- **CON-003**: Two NPCs played in one conversation shared plot the model had invented for
  the first. A typo in "play as X" drafted a new NPC.
- **CON-004**: The GM wants a talk to live with the NPC, and the NPC to know only what it
  could know: no metagaming, no rules it cannot see, no rolls decided for the table.

## Decision

**A talk is a conversation tied to one NPC. It runs on its own `in_character` prompt, sees
that NPC's record and only the passages about it, and is never a source.**

1. **A talk belongs to a character.** `conversation.character_id` is set for a talk and
   null for Quillbert's chat. The two lists never mix. Deleting the NPC deletes its talks.
2. **Its own profile.** `prompts/in_character.py` has its own version hash (ADR-0024). It
   speaks in quotes, adds at most two gestures in `*asterisks*`, follows the record's
   `voice`, and answers in the GM's language. It carries no Idea marks: the whole panel says
   *In character · not canon* instead.
3. **What the NPC knows.** The record (name, role, voice, bio and the rest), its saved
   connections, the game system's name, and at most four indexed passages that name the
   NPC, its usual place or a connected record. The GM's private notes go only while the GM
   turns on the secret switch (DEC-004). The panel shows the list as *What she was given*.
4. **Rolls stay with the table.** When a line calls for a check, the NPC offers both
   branches as `[Insight — success] …` and `[failure] …`, skill names in English, a DC only
   when the record or the GM gives one. The GM picks what happened.
5. **`[brackets]` are the GM's asides** to the NPC, never spoken back.
6. **Nothing is saved for the GM.** A reply is kept in the talk only. *Keep in her notes*
   fills the NPC's notes field, and the GM saves it (ADR-0011). A talk is never indexed
   (BND-008).
7. **`open_talk` (UI tool).** When the GM asks Quillbert to play an NPC, Quillbert calls
   `open_talk` with a name from *Existing characters*. An unknown name is a question,
   never a new draft. The app asks it: when no NPC has that name, the tool opens nothing
   and returns the question to the GM. The tool description also tells the model to ask,
   but a real-model run (6 of 6) still called the tool, so the app's check is the rule.
8. **`voice` on the character.** A text field, up to 600 characters: how they speak and
   move. NPC drafts can fill it. Speech audio waits for #115.

## Consequences

### Positive

- **POS-001**: An NPC sounds like its record, and stays apart from the others.
- **POS-002**: Past talks are on the NPC page, so the GM can pick one up a week later.
- **POS-003**: The GM's notes cannot leak into play unless the GM asks for it.

### Negative

- **NEG-001**: The passage filter is by words in the name, the place and connected names.
  A passage that speaks of the NPC by a nickname is missed.
- **NEG-002**: A talk shows no citations. A fact the NPC states from a passage is not
  marked as one; the GM reads *What she was given*.
- **NEG-003**: Two prompts to keep in step on shared rules (language, dark themes).

## Alternatives Considered

- **ALT-001: Play NPCs in Quillbert's chat with a mode switch.** Reverses ADR-0026's one
  profile for chat, and keeps CON-003. Rejected.
- **ALT-002: Give the NPC the whole campaign search.** Lets it know what it could not.
  Rejected.
- **ALT-003: Let the NPC roll.** Takes the dice from the table. Rejected.

## Implementation Notes

- **IMP-001**: `RunAssistantTurn` hands a talk to `RunTalkTurn`
  (`app/application/assistant/talk.py`); the HTTP surface is the same conversation routes
  with `characterId`.
- **IMP-002**: The secret switch is the AG-UI context entry `npc_secret` with value `on`.
- **IMP-003**: Migration `0030` adds `character.voice` and `conversation.character_id`.

## References

- **REF-001**: [Assistant prompts](../assistant-prompts.md), the in_character profile
- **REF-002**: [Data model](../data-model.md), Character and Conversation
- **REF-003**: Issue #229
