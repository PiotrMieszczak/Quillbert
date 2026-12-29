---
title: "ADR-0050: The mind map is a free board that reads connections and stores only places"
status: "Accepted"
date: "2026-12-29"
authors: "Piotr Mieszczak"
tags: ["architecture", "decision", "frontend", "data-model", "assistant", "tools", "ag-ui"]
supersedes: ""
superseded_by: ""
---

# ADR-0050: The mind map is a free board that reads connections and stores only places

## Status

Proposed | **Accepted** | Rejected | Superseded | Deprecated

Builds on [ADR-0048](adr-0048-record-connections.md). Adds one UI tool to the list of
[ADR-0037](adr-0037-ag-ui-frontend-tools.md). ADR-0011 and ADR-0046 stand.

## Context

- **CON-001**: The GM wants to see how characters, factions, quests and places connect, on
  a board they arrange themselves (#304, layout C approved 2026-12-29).
- **CON-002**: Connections are rows; a quest's giver, place and parent and a place's parent
  are fields (ADR-0048). The map has to show both without a second copy.
- **CON-003**: The page must stay smooth with 200 records and 400 connections.
- **CON-004**: Quillbert has to open the map, know what it shows, and work on it, and never
  save (ADR-0011, BND-007).

## Decision

**One read gives the whole map. The only thing the map stores of its own is where each card
lies. Quillbert can open it and fill in a change; it saves nothing.**

1. **`GET /campaigns/{cid}/graph`** returns every record, every saved connection, and the
   links kept as fields, marked with which field. The map draws those links thinner and
   without a colour, and they are changed on the record's own page.
2. **A card's place is a row of `graph_spot`**, one per record. Until the GM moves a card,
   the browser lays the map out itself and stores nothing. The first move stores every
   card's place, so the rest do not shift around it. A record added later is placed among
   the others, which stay put.
3. **Places save without a Save button.** Where a card lies is not a campaign fact, and only
   the GM's own hand moves one. Connections drawn on the map open the usual form, and
   nothing is stored until *Connect* or *Save*.
4. **React Flow (`@xyflow/react`) draws the board and `d3-force` lays it out**, both in a
   file that loads only when the map opens on a wide screen.
5. **A phone gets a list, not a board**: every record, then one record with its connections.
   Both show the same data and the same form.
6. **`open_mind_map` opens the map**, whole or around one record, optionally with only some
   kinds shown. It refuses an unknown or shared name, and never leaves unsaved changes. On
   the map, `edit_connection` fills in the form there instead of leaving for a record page.
7. **The screen view (ADR-0046) carries** the record in focus and the filter. The server
   adds the names and connections itself. GM notes stay out (DEC-004).

## Consequences

### Positive

- **POS-001**: A connection made on a record page is on the map at once, and the other way
  round: both read the same rows.
- **POS-002**: Measured with 200 records and 400 connections, in headless Chromium without
  a graphics card: median 16.7 ms a frame while panning, zooming and dragging, with 95 of
  100 frames of a drag under 34 ms.

### Negative

- **NEG-001**: Two libraries (React Flow, MIT; d3-force, ISC). They stay out of the first
  load.
- **NEG-002**: `graph_spot` ends are polymorphic, as in ADR-0048, so no foreign key guards
  them. The use case that deletes a record removes its place too.
- **NEG-003**: Two people arranging one map would overwrite each other. A campaign has one GM.
- **NEG-004**: The prompt grows by one schema and one rule, which changes its version.

## Alternatives Considered

- **ALT-001: Lay the map out on every visit.** Nothing to store, and the GM loses the
  picture they know. Rejected.
- **ALT-002: Copy field links into connections.** Rejected in ADR-0048 already.
- **ALT-003: Draw with plain SVG.** No library, and pan, zoom, touch, keyboard and
  drag-to-connect to write by hand. Rejected.
- **ALT-004: A canvas renderer (Cytoscape.js, Sigma).** Built for thousands of nodes; cards
  would not be real elements a keyboard or a screen reader can reach. Rejected.

## Implementation Notes

- **IMP-001**: Positions are in the map's own units, not pixels of a screen.
- **IMP-002**: Faction members join the map once they are stored (#150).

## References

- **REF-001**: [Data model](../data-model.md), Relationship
- **REF-002**: [API contract](../api-contract.md), Relationships
- **REF-003**: [ADR-0046](adr-0046-screen-awareness.md), what the screen view carries
