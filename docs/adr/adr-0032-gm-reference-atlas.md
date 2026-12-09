---
title: "ADR-0032: A GM reference atlas; maps narrow the virtual-tabletop non-goal"
status: "Accepted"
date: "2026-12-04"
authors: "Piotr Mieszczak"
tags: ["architecture", "decision", "product", "data-model", "maps"]
supersedes: ""
superseded_by: ""
---

# ADR-0032: A GM reference atlas; maps narrow the virtual-tabletop non-goal

## Status

Proposed | **Accepted** | Rejected | Superseded | Deprecated

Narrows one non-goal of [the product brief](../product-brief.md): "Not a virtual
tabletop. No maps, tokens, initiative tracking, or dice rolling." Everything in that
line except the word "maps" stands.

## Context

- **CON-001**: A GM preps with a map open: where things are, who is there, what is
  hidden there. Today that lives in another tool (World Anvil, Kanka, LegendKeeper), away
  from the campaign's characters, factions and sources.
- **CON-002**: The product brief excludes maps, but as part of excluding a virtual
  tabletop. A VTT map is a play surface: tokens, a grid, fog of war, a player view. A
  reference map is a picture with pins. The brief did not separate the two.
- **CON-003**: In every comparable tool the core loop is the same: upload an image, click
  to drop a pin, give it a title, text, an icon and a colour, link it to a record, drag
  it. Layers, shapes, labels and player visibility are extras, several of them paid.
- **CON-004**: `Region` is specified as the one place entity at every scale (DEC-006) and
  is not built. Characters and factions are built.
- **CON-005**: The polymorphic `relationship` edge (`source_type` + `source_id`) is
  specified in the data model and not built either. It is the precedent for a link to
  "one record of several kinds".

## Decision

**A campaign has an atlas: maps the GM uploads, with markers the GM places. It is a
GM-only reference surface, never a play surface.**

1. **What it is not.** No tokens, no grid, no fog of war, no initiative, no measuring,
   no player view. The "not player-facing" non-goal is untouched.
2. **Maps.** A campaign has any number of maps. A map is a name and one image
   ([ADR-0033](adr-0033-map-image-and-rendering.md)). `map` scopes through `campaign_id`
   (DEC-005); deleting the campaign or the map deletes its markers and image.
3. **Markers.** A marker is a standalone pin with its own `title`, `description` and
   `notes`, an `icon` and a `color`. `notes` is GM-private and never reaches the
   assistant (DEC-004). A marker is not a Region and does not require one.
4. **Position.** `x` and `y` are fractions of the image's width and height, 0 to 1. They
   are not pixels, so a pin survives a replacement image of a different resolution.
5. **Link.** A marker may link to one record through `target_type` + `target_id`, the
   shape of the `relationship` edge. Types are `character`, `faction` and `map`. A link
   to a map is how maps nest: the world map's pin opens the city map. When the target is
   deleted the link is cleared and the pin stays.
6. **Tags.** A marker carries free tags the GM types (`tags text[]`, as on a character).
   The editor offers the tags already used in the campaign and accepts a new one. The
   viewer filters by tag; the filter is view state in the browser and is not stored.
   There is no tag table: a tag exists while a marker carries it.
7. **Writes.** Only the GM creates, moves and edits markers. No assistant tool writes
   one (BND-007); a later `propose_marker` would return a draft like every other tool.
8. **Reads.** Marker text becomes a source the assistant can cite. How is
   [ADR-0034](adr-0034-marker-text-as-source.md).

## Consequences

### Positive

- **POS-001**: The map sits beside the records it refers to. A pin opens the character
  or faction it links to.
- **POS-002**: Maps ship without waiting for Regions. `region` joins the link types when
  Regions are built, with no change to existing rows.
- **POS-003**: Nested maps cost no table: they are one more link type.
- **POS-004**: BND-003 and BND-007 hold without an exception. Every map query filters by
  campaign, and nothing but a GM request writes a marker.

### Negative

- **NEG-001**: The brief's non-goal is now a judgement call instead of a bright line.
  Decision 1 is the line; each item on it needs a new ADR to cross.
- **NEG-002**: A place can be described twice once Regions exist: in a marker's
  description and in a Region's. Linking the marker to the Region is the answer, and it
  is not enforced.
- **NEG-003**: `target_id` has no foreign key, like the `relationship` edge. Clearing a
  link when its target is deleted is application code and needs a test per target type.
- **NEG-004**: The link is one record. A tavern pin cannot link to both its owner and
  the faction that meets there.

## Alternatives Considered

- **ALT-001: Every marker is a Region.** One description of each place, and DEC-006 used
  as designed. It requires building Regions first and makes a quick pin impossible.
  Rejected for now. Revisit when Regions ship: a marker linked to a Region could then
  show the Region's text instead of its own.
- **ALT-002: Keep the non-goal; link out to an external map tool.** No work, and the map
  stays cut off from the campaign's records and sources. Rejected.
- **ALT-003: Drop the non-goal entirely.** Leaves tokens and fog open to drift in.
  Rejected: a play surface is a different product.
- **ALT-004: Layers, polygons, lines and text labels.** Extras in every tool surveyed.
  Deferred. Revisit when a GM asks for a region outline or a route a pin cannot express.
- **ALT-005: Player-visible markers.** Needs a player view, which the brief excludes.
  Deferred with that non-goal.
- **ALT-006: Many links per marker.** Needs a join table. Deferred. Revisit when the
  `relationship` edge table is built: a marker could then be an edge endpoint.

## Implementation Notes

- **IMP-001**: Tables `map` and `map_marker`. A marker carries
  `campaign_id` as well as `map_id` so the repository filter of BND-003 needs no join.
  Row-level security is enabled on each, as on every table.
- **IMP-002**: Backend follows the faction slice layer for layer: `domain/maps`,
  `application/maps`, memory and SQL repositories, `routers/maps.py`. The application
  layer is one `Atlas` service, not a class per use case: a dozen small operations share
  the same lookups and the source rebuild. Paths are
  `/campaigns/{cid}/maps[/{id}]`, `…/maps/{id}/markers[/{markerId}]` and
  `…/maps/tags`.
- **IMP-003**: Frontend domain `domains/maps`, a Maps item on the nav rail and in the
  mobile More sheet.
- **IMP-004**: `product-brief.md`, `mvp-scope.md`, `data-model.md` (entities and a new
  DEC), `api-contract.md` and `design/overview.md` change in the pull requests that
  change behaviour, not here.
- **IMP-005**: Stories: #176 (epic); maps and image #177; markers, tags and links
  #178. Deferred: #181 (shapes), #182 (Region link), #183 (player view).

## References

- **REF-001**: [Product brief](../product-brief.md), "Explicit non-goals".
- **REF-002**: [Data model](../data-model.md): DEC-004, DEC-005, DEC-006, Relationship.
- **REF-003**: [ADR-0011](adr-0011-assistant-tools.md), BND-007; BND-003.
- **REF-004**: [ADR-0033](adr-0033-map-image-and-rendering.md),
  [ADR-0034](adr-0034-marker-text-as-source.md).
- **REF-005**: Prior art: World Anvil interactive maps, Kanka maps
  (docs.kanka.io/en/latest/entries/maps), LegendKeeper atlas, Obsidian Leaflet.
