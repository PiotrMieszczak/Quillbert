---
title: "ADR-0034: Saved marker text is a campaign source"
status: "Accepted"
date: "2026-12-04"
authors: "Piotr Mieszczak"
tags: ["architecture", "decision", "retrieval", "assistant", "maps"]
supersedes: ""
superseded_by: ""
---

# ADR-0034: Saved marker text is a campaign source

## Status

Proposed | **Accepted** | Rejected | Superseded | Deprecated

## Context

- **CON-001**: [ADR-0032](adr-0032-gm-reference-atlas.md) lets a GM write a title and a
  description on each marker. That is campaign fact the GM saved: "what is at the
  Salt Gate?" should be answerable and citable.
- **CON-002**: Only documents are indexed. A `chunk` belongs to a `document`, and search
  and citation run on chunks. Characters and factions are not indexed.
- **CON-003**: [ADR-0026](adr-0026-one-assistant-claim-provenance.md) decision 3 already
  made saved text a source without new storage: a note is a Markdown document uploaded
  through the ordinary path. Its ALT-005 and ALT-006 rejected a separate memory entity
  because it would repeat documents, chunks, search and citation.
- **CON-004**: `notes` is GM-private and kept out of assistant context (DEC-004).
- **CON-005**: Ingestion is deterministic (ADR-0002, BND-001), and only what the GM
  saves is indexed (BND-008, AC-017).

## Decision

**Each map owns one generated Markdown document holding its markers' titles, tags and
descriptions. It is indexed and cited like any other campaign document.**

1. **Content.** `map-<map-slug>.md`: the map's name as the title, then one heading per
   marker with its title, followed by a `Tags: a, b` line when it has tags and then
   its description. Markers are ordered by id so the
   same markers always produce the same bytes.
2. **Never included.** `notes`, positions, icons, colours and links. A marker
   with an empty description contributes its title only.
3. **When.** The document is rebuilt after a marker is created, edited or deleted, and
   after the map is renamed. The new document goes through the ordinary upload and
   ingestion; the previous one is deleted. Deleting the map deletes its document.
4. **No model.** The document is string formatting of saved fields. Nothing generative
   touches it before ingestion.
5. **Failure.** Saving a marker succeeds even if the rebuild fails. The source is then
   stale, not wrong, and the next marker save rebuilds it.
6. **Citation.** A claim drawn from a marker cites the map's document, as any note is
   cited. The citation names the map, not the pin.

## Consequences

### Positive

- **POS-001**: No new index, search path or citation kind. ADR-0026 POS-003 holds for
  maps as it does for notes.
- **POS-002**: BND-001 and BND-008 hold without an exception: deterministic text, saved
  by the GM.
- **POS-003**: The private field cannot leak through retrieval, because it is never
  written to the document. One test asserts it.

### Negative

- **NEG-001**: Every marker edit re-ingests and re-embeds the whole map's document. A
  map with many long descriptions makes each save cost an embedding call.
- **NEG-002**: A citation points at the map's document, not at the marker. The GM sees
  which map, and has to find the pin.
- **NEG-003**: Generated documents appear among the campaign's documents unless the
  library hides them. The GM could delete one; the next marker save restores it.
- **NEG-004**: Between a failed rebuild and the next save, the assistant answers from
  the older text (decision 5).
- **NEG-005**: Text on the map image itself is not searchable. Only what the GM typed
  into markers is.

## Alternatives Considered

- **ALT-001: One document per marker.** Small re-embeds and a citation that names the
  pin. Many tiny documents in the library and one upload per marker. Revisit if NEG-001
  or NEG-002 is felt.
- **ALT-002: Index marker rows directly in `chunk`.** `chunk` requires a document, so
  this means a second kind of source through search and citation. Rejected for the
  reason given in ADR-0026 ALT-006.
- **ALT-003: Put marker text in the prompt when a map is open.** No indexing, and
  nothing is citable; it also only works while the GM is looking at that map. Rejected.
- **ALT-004: Do not index markers.** Simplest. The GM's saved place descriptions would
  then be the one kind of saved campaign text the assistant cannot cite. Rejected by the
  maintainer.
- **ALT-005: Read labels off the image with OCR or a vision model.** A vision model in
  ingestion breaks BND-001 (ADR-0002 ALT-001). Deterministic OCR on hand-lettered maps
  is poor. Rejected.
- **ALT-006: Rebuild on a timer or debounce.** Fewer embedding calls, and a window where
  a saved pin is not yet a source. Deferred with NEG-001.

## Implementation Notes

- **IMP-001**: `map.source_document_id` holds the current document, nullable.
- **IMP-002**: `Atlas._sync` in `application/maps/atlas.py`, called after every marker
  and map change, building on `application/documents/upload_document.py` and
  `delete_document.py`. `.md` is already an accepted document type. An upload keeps only
  the file's bare name, so the name is `map-<slug>.md`, not a path.
- **IMP-006**: Identical text is the same document (the shelf dedupes by sha256), so a
  change to `notes` or position re-embeds nothing. The text carries a line naming the
  map's id, so two maps with the same name and marker text never share one document.
- **IMP-003**: Tests: `notes` never appears in the generated text; the same markers give
  the same bytes; deleting a map removes its document; a failing rebuild does not fail
  the marker save.
- **IMP-004**: The generated documents are listed among the campaign's documents under
  their file name. Hiding or labelling them is left to design.
- **IMP-005**: Story #179.
- **IMP-007**: A rebuild replaces the document, and a citation's chunk cascades away with
  it. Before the old document is dropped, `ConversationRepo.keep_citations` turns its
  citations into snapshots (passage in `quote`, attribution `Earlier version`), as
  ADR-0031 does for external passages, so a reply keeps its provenance. Deleting a map
  is the GM removing a source: its citations go, as for any deleted document.

## References

- **REF-001**: [ADR-0032](adr-0032-gm-reference-atlas.md).
- **REF-002**: [ADR-0026](adr-0026-one-assistant-claim-provenance.md): decision 3,
  POS-003, ALT-005, ALT-006; BND-008, AC-017.
- **REF-003**: [ADR-0002](adr-0002-deterministic-extraction.md), BND-001.
- **REF-004**: [Data model](../data-model.md): DEC-004, Document and Chunk.
