---
title: "ADR-0056: A bare ask for an adventure is answered with questions, and the draft tool waits"
status: "Accepted"
date: "2026-12-29"
authors: "Piotr Mieszczak"
tags: ["architecture", "decision", "adventures", "assistant"]
supersedes: ""
superseded_by: ""
---

# ADR-0056: A bare ask for an adventure is answered with questions, and the draft tool waits

## Status

Proposed | **Accepted** | Rejected | Superseded | Deprecated

Replaces decision 1 of [ADR-0055](adr-0055-adventure-draft-in-one-call.md) and adds one exception to
decision 2 of [ADR-0026](adr-0026-one-assistant-claim-provenance.md). The rest of both stands.

## Context

- **CON-001**: "Help me create an adventure" should open a talk about what kind the GM wants. An
  adventure nobody asked for is work to read and throw away.
- **CON-002**: Told in the prompt to ask first, the chat model still drafted at once in 6 of 40 tries.
- **CON-003**: A paragraph without a citation is labelled an idea. A list of questions under "Idea,
  not from your material" reads as nonsense.

## Decision

1. **Three to five questions in one message**, on what the GM has not said: kind and mood, subject,
   length and party level, and who or where from the campaign. Each may name a few choices.
2. **The server decides when to wait.** An ask to make an adventure in fewer than twelve words, not
   in answer to a reply with two or more questions and without "surprise me", goes to the model without
   `open_adventure_draft`. When the message is only that order ("Make me a pirate adventure"), it
   goes without any tool: left with the others, the model called one of them, with no text, in 3 of
   10 tries. Everything else follows the prompt as before.
3. **A list of two or more questions is not an idea**, nor is the one line above it. A question inside
   a sentence still is, because it can carry a claim.

## Consequences

### Positive

- **POS-001**: No draft card can appear for a bare ask, whatever the model does.

### Negative

- **NEG-001**: The word lists know English and Polish. In another language only the prompt asks.
- **NEG-002**: "Make me a pirate adventure" gets questions too. "Surprise me" skips them.
- **NEG-003**: A false claim put inside a listed question is not marked.

## Alternatives Considered

- **ALT-001: A stronger prompt alone.** Tried in three rounds for ADR-0055; it never held every time.
  Rejected.
- **ALT-002: A form with fields.** It asks everything of everyone, also of a GM who has said it.
  Rejected.

## Implementation Notes

- **IMP-001**: `while_asking` in `application/assistant/tools.py`; `isAsking` in the panel's
  `paragraphs.ts`. `evals/adventure_draft.py` checks both languages on the real model.

## References

- **REF-001**: [ADR-0026](adr-0026-one-assistant-claim-provenance.md)
- **REF-002**: [ADR-0055](adr-0055-adventure-draft-in-one-call.md)
