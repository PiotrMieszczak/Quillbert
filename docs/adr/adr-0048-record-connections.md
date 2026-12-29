---
title: "ADR-0048: Connections between any two records, stored once, changed by the GM"
status: "Accepted"
date: "2026-12-29"
authors: "Piotr Mieszczak"
tags: ["architecture", "decision", "data-model", "assistant", "tools", "ag-ui"]
supersedes: ""
superseded_by: ""
---

# ADR-0048: Connections between any two records, stored once, changed by the GM

## Status

Proposed | **Accepted** | Rejected | Superseded | Deprecated

Builds DEC-003's `relationship` table and widens its ends. Adds two UI tools to the list of
[ADR-0037](adr-0037-ag-ui-frontend-tools.md). ADR-0011, ADR-0026 and ADR-0043 stand.

## Context

- **CON-001**: The data model planned `relationship` rows between characters and factions.
  The GM's mind map (#304) also needs quests and places.
- **CON-002**: Some links are fields already: a quest's giver, place and parent, and a
  place's parent. Stored twice, the two copies would disagree.
- **CON-003**: The five kinds (`ally`, `enemy`, `family`, `professional`, `neutral`) drive
  colour everywhere, but do not say "owes her 200 gold".
- **CON-004**: No tool writes to the campaign (ADR-0011, BND-007), and an invention must
  not read as fact (ADR-0026).

## Decision

**A connection joins any two characters, factions, quests or places of one campaign. It has
one of the five kinds and an optional label, and is one row for both directions. Quillbert
drafts and fills in; only the GM saves.**

1. **One row per pair.** The two ends are kept in a fixed order and the pair is unique, so
   connecting A to B and B to A is the same row. A second one is refused (`409`).
2. **Field links are never copied.** A quest's giver, place and parent, and a place's
   parent, stay fields. Readers of connections add them from there.
3. **Deleting a record deletes its connections**, in the use case that deletes the record.
   The ends are polymorphic, so the database cannot do it with a foreign key.
4. **A connection has its own Save**, apart from the record page's, because it belongs to
   two records.
5. **`open_connection_draft` shows a card in the chat** with *Create connection* and
   *Discard*. Each filled field names its source or is marked as an idea. One call lists
   every pair, one card each: asked for one call a pair, the model stopped after the first.
6. **`edit_connection` opens the first record's page with the change filled in**, on the
   rule of ADR-0043 decision 1. It refuses over unsaved work, and shows a draft card when the pair
   is not connected yet. There is no tool that
   removes one: the GM presses Remove.
7. **What the model sees.** When either tool is offered, the turn also lists factions and
   the saved connections, up to 200 of each. The open record's connections are part of
   the screen (ADR-0046). None of it is a source to cite.

## Consequences

### Positive

- **POS-001**: The mind map reads its edges from one list and the fields it already has.
- **POS-002**: The same connection shows on both records' pages with nothing to keep in step.

### Negative

- **NEG-001**: A pair has one kind and one label. "Family and enemies" has to pick a colour
  and say the rest in words.
- **NEG-002**: A connection has no direction, so "owes" does not say who owes whom unless
  the label does.
- **NEG-003**: Nothing in the database stops a row whose end is gone. A record deleted in
  the same moment as a connection to it is made can leave one behind.
- **NEG-004**: The prompt grows by two schemas, a rule and two lists, which changes the
  prompt version.

## Alternatives Considered

- **ALT-001: A foreign key per end type.** Eight nullable columns, with a check that two
  are set. It would close NEG-003 and make every query longer. Rejected.
- **ALT-002: Copy quest givers and places into the table.** One list to read, two truths to
  keep. Rejected.
- **ALT-003: Several connections per pair.** It would allow two kinds at once, and make
  "the connection between A and B" ambiguous in the chat and on the map. Rejected for now.

## Implementation Notes

- **IMP-001**: In code the entity is `Edge` (`app/domain/relationships`), because
  `Relationship` is the enum of five kinds. The GM reads "connection".
- **IMP-002**: The browser's side is `domains/relationships`; `domains/connections` was
  already the GM's MCP servers.

## References

- **REF-001**: [Data model](../data-model.md), Relationship and DEC-003
- **REF-002**: [ADR-0043](adr-0043-map-ag-ui-tools.md), filling the form of a saved record
- **REF-003**: [ADR-0026](adr-0026-one-assistant-claim-provenance.md), sources and ideas
