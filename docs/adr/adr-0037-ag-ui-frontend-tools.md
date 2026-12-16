---
title: "ADR-0037: AG-UI frontend tools; a draft opens on the record's page"
status: "Proposed"
date: "2026-12-16"
authors: "Piotr Mieszczak"
tags: ["architecture", "decision", "assistant", "tools", "ag-ui", "safety"]
supersedes: ""
superseded_by: ""
---

# ADR-0037: AG-UI frontend tools; a draft opens on the record's page

## Status

**Proposed** | Accepted | Rejected | Superseded | Deprecated

Partly replaces [ADR-0009](adr-0009-ag-ui-protocol.md) (its "streaming only" scope) and
[ADR-0011](adr-0011-assistant-tools.md) (where a draft is shown). Both stand otherwise.

## Context

- **CON-001**: A GM asked Quillbert to "extract the NPCs and create them on the NPC page".
  It could only print them: the model is offered no tools, and the endpoint reads only
  the last user message of the AG-UI run input (#164, #166).
- **CON-002**: [ADR-0011](adr-0011-assistant-tools.md) already allows extract-and-propose
  from indexed chunks, on request, with the GM committing. It pictured the draft as a
  form inside a chat bubble; the design has no such form, and the NPC page already has a
  full one.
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
runs them. The first, `open_character_draft`, opens the NPC page, or the party page for a
player character, with a filled form that the GM saves or discards.**

1. **Names, not schemas, come from the client.** The server keeps an allowlist of UI tool
   names and their schemas. A tool in the run input whose name is on the list is offered
   to the model with the server's schema and description; any other is ignored.
2. **The Gateway offers and streams them.** The adapter sends the schemas with the
   request and turns the streamed call into one tool call. It is emitted as
   `TOOL_CALL_START`, `TOOL_CALL_ARGS`, `TOOL_CALL_END`, after the reply's citations.
3. **A UI tool call ends the run.** The browser runs it when the run finishes. Returning
   its result into a following run, so the model can go on, arrives with chained steps
   (#168); this ADR does not need it.
4. **One draft per turn.** Only the first `open_character_draft` call in a reply is
   emitted; the rest are dropped and logged.
5. **The draft opens on the real page.** The NPC or party page opens in its create state with the
   fields filled. Nothing is saved until the GM clicks Create, which calls the ordinary
   `POST /characters` (ADR-0011 IMP-005). The proposal rule stands; only where the draft
   is shown changes.
6. **Never over unsaved work.** If a record page with unsaved edits is open, the tool
   changes nothing and the chat says why.
7. **Sources per field.** The call carries the `S` labels each field came from. The server
   resolves them as it resolves labels in text, so they become the reply's citations, and
   a label it did not show is dropped. The page lists each filled field with its source,
   or marks it as not from the material (AC-014, ADR-0026). GM notes are never filled.
8. **Bad calls are visible and inert.** An unknown tool or arguments that fail the
   schema show an error in the chat and open nothing.
9. **The record of the turn.** The stored reply keeps its text and citations; the chip
   label gains "Drafted <name>". The draft itself is not stored (ADR-0011 IMP-004).
10. **What was created shows in the chat.** After Create, the reply that drafted the
    character shows a card read from the saved record: name, role, portrait, the start of
    the bio, and a link to open it. The link between reply and record is browser state.

## Consequences

### Positive

- **POS-001**: The GM's ask works with the form they already know, and the GM still
  commits (BND-007).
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

## Alternatives Considered

### Draft form inside the chat

- **ALT-001**: **Description**: As ADR-0011 pictured: render the NPC fields in a bubble.
- **ALT-002**: **Rejection Reason**: A second NPC form to build and keep in step with the
  page, in a 360 px panel. The page form already validates and saves.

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
