---
title: "ADR-0035: The assistant picks which connected sources to ask"
status: "Accepted"
date: "2026-12-10"
authors: "Piotr Mieszczak"
tags: ["architecture", "decision", "retrieval", "assistant", "integration", "security"]
supersedes: ""
superseded_by: ""
---

# ADR-0035: The assistant picks which connected sources to ask

## Status

Proposed | **Accepted** | Rejected | Superseded | Deprecated

Replaces decisions 5 (the limits, for the connection count only) and 6 (how a source is
used) of [ADR-0031](adr-0031-gm-connected-sources.md). Its other decisions stand: read
only, HTTPS only, the address guard, consent per campaign, sealed tokens, and
`External · {name}` citations.

## Context

- **CON-001**: ADR-0031 capped a GM at three connections because every switched-on
  connection is called on every turn. Each one adds up to 8 s and one more list to the
  rank fusion (ADR-0031 NEG-005).
- **CON-002**: The catalog (#195) makes connecting easy: a rules reference, notes, a
  board, a VTT bridge. The maintainer's ruling (2026-12-09): no cap, and sources are not
  all used at once; which one is asked depends on the question.
- **CON-003**: A server's tool names, descriptions and schemas are untrusted (ADR-0031
  CON-002). A model that reads them can be steered by them.
- **CON-004**: ADR-0011's tool loop is not built. A loop that lets the model call any
  ticked tool with any arguments widens the injection surface ADR-0031 ALT-003 named.
- **CON-005**: Only the question may leave Quillbert (ADR-0031 decision 7). A query a
  model writes must not carry campaign text, notes or history with it.

## Decision

**No cap on connections. On each turn with at least one switched-on source, one routing
call picks the sources to ask, possibly none, and writes a short query for each.
Quillbert then calls only those, inside a fixed budget.**

1. **No connection cap.** A GM may save as many connections as they like. The tool cap
   per connection (50) and the rate limit on "test connection" stay.
2. **Routing.** When a campaign has at least one switched-on connection with a ticked
   tool, the Gateway makes one non-streaming routing call before the answer. It returns
   a list of `{source, query}`. A turn with no switched-on source makes no routing
   call.
3. **What the router sees.** The GM's question, and per source a key (`C1`…), the name
   the GM gave it, and a description: our catalog text for a catalog entry, plus the
   GM's own one-line description if they wrote one. Never a server's tool names,
   descriptions or schemas, never chunks, notes or history.
4. **What is sent.** Each chosen source gets the router's query, at most 200 characters,
   in the query argument of its ticked read-only tools. Because the router saw only the
   question and the source cards, the query can hold nothing else from the campaign. An
   empty query falls back to the question.
5. **Budget.** At most 4 tool calls per answer across all sources, shared in the order
   the router chose; a source past the budget is not called. Routing has 4 s; routing
   and calls together have 10 s. A source that fails or runs late is "not reached", as
   before.
6. **Failure.** If routing fails, times out or returns something unreadable, no source is
   asked and the turn answers from the campaign alone. The search line says so.
7. **Still no model-chosen tools.** The model chooses sources, not tools, and writes a
   query, not arguments. Which ticked tool runs stays the GM's choice, in the order they
   ticked. ADR-0011's general tool loop is not built by this ADR.

## Consequences

### Positive

- **POS-001**: A GM can connect every source they keep without slowing turns that do not
  need them. A rules question does not wait on a notes vault.
- **POS-002**: The router reads only text we or the GM wrote. A hostile server cannot
  steer which source is picked, and still cannot steer an argument beyond a query
  derived from the question (ADR-0031 POS-003 holds in substance).
- **POS-003**: The 4-call budget bounds cost and latency per answer whatever the number
  of connections (ADR-0011 NEG-002).

### Negative

- **NEG-001**: One more model round trip on turns with a source switched on, and its
  tokens are not on the message trace. The cost is logged only.
- **NEG-002**: The router can miss a source that held the answer, or pick one that did
  not. Quality now depends on our catalog descriptions and the GM's own one-liners.
- **NEG-003**: The router sees only the question, so a follow-up such as "and his
  brother?" routes without the context that names him.
- **NEG-004**: A custom server with no GM description is a name alone to the router.

## Alternatives Considered

- **ALT-001: Keep the cap and call every source.** Simple and predictable, rejected by
  the maintainer: the cap is arbitrary, and calling everything is slow.
- **ALT-002: ADR-0011's general tool loop now.** The model would see tool schemas and
  write arguments; that is the injection surface of CON-003. Deferred, not rejected.
- **ALT-003: Rank sources with embeddings of their descriptions.** No model call, but a
  threshold to tune, no "none" answer, and no query rewrite for keyword search tools.
- **ALT-004: Let the GM pick sources per message.** Explicit, but it moves work onto the
  GM every turn; a manual override can still come later.

## Implementation Notes

- **IMP-001**: `LLMProvider.route(question, sources)` returns picks; the prompt lives in
  `adapters/llm/prompts/route.py`, versioned by hash like the research prompt.
- **IMP-002**: `ExternalSources` builds the source cards, calls `route`, shares the
  budget, then calls the chosen connections in parallel. Story #196.
- **IMP-003**: `mcp_server.description` holds the GM's one-liner, at most 200
  characters. `MAX_CONNECTIONS` is removed (#195).

## References

- **REF-001**: [ADR-0031](adr-0031-gm-connected-sources.md): decisions 5 and 6 are
  replaced here.
- **REF-002**: [ADR-0011](adr-0011-assistant-tools.md): the tool loop and its bound.
- **REF-003**: [ADR-0019](adr-0019-openrouter-privacy-routing.md), BND-002: routing goes
  through the Gateway.
- **REF-004**: #195, #196 under epic #157.
