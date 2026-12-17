---
title: "ADR-0037: AG-UI frontend tools; a draft shows as a card in the chat"
status: "Accepted"
date: "2026-12-16"
authors: "Piotr Mieszczak"
tags: ["architecture", "decision", "assistant", "tools", "ag-ui", "safety"]
supersedes: ""
superseded_by: ""
---

# ADR-0037: AG-UI frontend tools; a draft shows as a card in the chat

## Status

Proposed | **Accepted** | Rejected | Superseded | Deprecated

Partly replaces [ADR-0009](adr-0009-ag-ui-protocol.md) (its "streaming only" scope) and
[ADR-0011](adr-0011-assistant-tools.md) (where a draft is shown). Both stand otherwise.

## Context

- **CON-001**: A GM asked Quillbert to "extract the NPCs and create them on the NPC page".
  It could only print them: the model is offered no tools, and the endpoint reads only
  the last user message of the AG-UI run input (#164, #166).
- **CON-002**: [ADR-0011](adr-0011-assistant-tools.md) already allows extract-and-propose
  from indexed chunks, on request, with the GM committing. It pictured the draft as a
  form inside a chat bubble. A first build opened the draft on the NPC page instead; the
  GM tried it on the real model and asked for the draft in the chat (2026-12-16). The
  same run showed empty bio, quote and stats, and a placeholder name.
- **CON-003**: [ADR-0009](adr-0009-ag-ui-protocol.md) adopted AG-UI for streaming only.
  AG-UI's frontend tools fit this case: the client declares tools in the run input, the
  agent streams a call, and the client runs it.
- **CON-004**: A model must never write to the campaign (BND-007), and every model call
  goes through the Gateway to a zero-retention endpoint (BND-002). The chat endpoint,
  `openai/gpt-6-luna` on Azure, lists `tools` as supported on OpenRouter (checked
  2026-12-16).
- **CON-005**: The run input is the client's claim. A tool's name, description and
  schema written by the browser would be prompt text the server did not write.

## Decision

**The browser offers named UI tools through AG-UI; the model may call them; the browser
runs them. The first, `open_character_draft`, shows a draft card under the reply that the
GM creates, edits on the NPC or party page, or discards.**

1. **Names, not schemas, come from the client.** The server keeps an allowlist of UI tool
   names and their schemas. A tool in the run input whose name is on the list is offered
   to the model with the server's schema and description; any other is ignored.
2. **The Gateway offers and streams them.** The adapter sends the schemas with the
   request and turns the streamed call into one tool call. It is emitted as
   `TOOL_CALL_START`, `TOOL_CALL_ARGS`, `TOOL_CALL_END`, after the reply's citations.
3. **A UI tool call ends the run.** The browser runs it when the run finishes. Returning
   its result into a following run, so the model can go on, arrives with chained steps
   (#168); this ADR does not need it.
4. **Up to ten drafts per turn.** A GM asking for several characters gets one call, and
   one card, each. Calls past the tenth are dropped and logged.
5. **The draft is a card in the chat (AG-UI generative UI).** It shows every field with
   its value and source, the stats, and Create, Edit on page and Discard. Edit on page
   opens the NPC or party page in its create state with the fields filled. Nothing is
   saved until the GM clicks Create, on the card or the page, which calls the ordinary
   `POST /characters` (ADR-0011 IMP-005). The proposal rule stands.
6. **Never over unsaved work.** If a record page with unsaved edits is open, the tool
   changes nothing and the chat says why.
7. **Sources per field.** The call carries the `S` labels each field came from. The server
   resolves them as it resolves labels in text, so they become the reply's citations, and
   a label it did not show is dropped. The card lists each filled field with its source,
   or marks it as not from the material (AC-014, ADR-0026). GM notes are never filled.
8. **Bad calls are visible and inert.** An unknown tool or arguments that fail the
   schema show an error in the chat and open nothing.
9. **The record of the turn.** The stored reply keeps its text and citations; the chip
   label gains "Drafted <name>". The draft itself is not stored (ADR-0011 IMP-004).
10. **What was created shows in the chat.** After Create, the draft card becomes a card
    read from the saved record: name, role, portrait, the start of the bio, and a link
    to open it. The link between reply and record is browser state.
11. **Stats follow the system's sheet.** When the campaign's system has a sheet
    (ADR-0030), the tool's `stats` property is built from it. The model takes stats from
    the Sources, or suggests them from the character's occupation as ideas. The server
    keeps only values the sheet accepts, so Create never fails on a suggestion.
12. **A new character starts with questions.** For a character the Sources do not hold,
    the model first asks what they do, where they fit and whether to make a portrait,
    then drafts from the campaign's notes. Every field is filled; invented ones are ideas.
    The portrait answer is carried as `portrait`. After Create, the created card opens
    the ADR-0036 generator for it (or offers it when not asked); only a kept draft is saved.

## Consequences

### Positive

- **POS-001**: The GM reviews and creates the draft where they asked for it, the full
  form is one click away, and the GM still commits (BND-007).
- **POS-002**: Tool prompt text stays server-written (CON-005), so the browser cannot
  steer the model through a tool description.
- **POS-003**: No new write path and no new table.

### Negative

- **NEG-001**: Without the tool result fed back, the model does not learn whether the
  draft opened. A second request may draft the same NPC again.
- **NEG-002**: The prompt grows by one tool schema and one rule, which changes the
  prompt version and needs the provenance eval rerun.
- **NEG-003**: The draft lives in browser state only. A reload before Create loses it, and
  after a reload the created-character card no longer shows under its reply.
- **NEG-004**: A turn that may draft searches twice when the GM answered a question, which
  costs one more embedding call.

## Alternatives Considered

### Draft only on the record's page

- **ALT-001**: **Description**: Open the NPC page with the filled form; no card in chat.
- **ALT-002**: **Rejection Reason**: Built first and tried on the real model: the GM lost
  the conversation's context and wanted to review the draft where they asked for it.
  The page stays one click away (Edit on page), so no second form is built.

### Server-run proposal tool

- **ALT-003**: **Description**: `propose_character` runs on the server and returns a
  draft object in a custom event.
- **ALT-004**: **Rejection Reason**: Opening a page is a browser action either way. A
  frontend tool is the AG-UI shape for it and keeps the server free of UI state.

### Auto-confirm as an opt-in

- **ALT-005**: **Description**: Let the GM switch on saving drafts without a click (#164).
- **ALT-006**: **Rejection Reason**: Contradicts ADR-0011's proposal rule and BND-007.
  Needs its own ADR if it is ever wanted.

## Implementation Notes

- **IMP-001**: The allowlist lives in `app/application/assistant/tools.py`; schemas and
  descriptions live in the Gateway adapter's prompts.
- **IMP-002**: The adapter keeps `require_parameters`, so an endpoint that cannot take
  `tools` errors instead of dropping them silently.
- **IMP-003**: A test asserts the allowlist ignores unknown names and that the browser's
  description never reaches the request.

## References

- **REF-001**: [ADR-0011](adr-0011-assistant-tools.md) — the proposal rule this keeps
- **REF-002**: [ADR-0009](adr-0009-ag-ui-protocol.md) — the protocol this widens
- **REF-003**: [ADR-0026](adr-0026-one-assistant-claim-provenance.md) — provenance per claim
- **REF-004**: [ADR-0019](adr-0019-openrouter-privacy-routing.md) — the zero-retention route
- **REF-005**: [AG-UI tools](https://docs.ag-ui.com/concepts/tools)
