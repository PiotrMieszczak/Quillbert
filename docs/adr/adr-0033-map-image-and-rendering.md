---
title: "ADR-0033: A map image is stored as uploaded and rendered as one image"
status: "Accepted"
date: "2026-12-04"
authors: "Piotr Mieszczak"
tags: ["architecture", "decision", "frontend", "files", "maps", "dependencies"]
supersedes: ""
superseded_by: ""
---

# ADR-0033: A map image is stored as uploaded and rendered as one image

## Status

Proposed | **Accepted** | Rejected | Superseded | Deprecated

## Context

- **CON-001**: [ADR-0032](adr-0032-gm-reference-atlas.md) gives a map one image. A
  fantasy map is large: commonly 2 to 20 MB and up to about 8000 px a side.
- **CON-002**: Images already have a path. Campaign banners and character portraits are
  checked by their first bytes (PNG, JPEG, WebP), capped at 10 MB, stored through the
  `FileStore` port, and served back to their owner by an API route with a versioned URL.
- **CON-003**: The backend has no image library. It never decodes an image.
- **CON-004**: The frontend has no pan, zoom, canvas or map library, and no ADR governs
  adding one. Its runtime dependencies are React, TanStack Query, zustand, the Supabase
  client and AG-UI.
- **CON-005**: A browser decodes an image to width × height × 4 bytes. 4000 × 4000 is
  about 64 MB; 8000 × 8000 is about 256 MB, which a phone may not survive.
- **CON-006**: A GM redraws maps. The replacement is usually the same map at another
  resolution, and sometimes a different crop.

## Decision

**The map image goes through the existing image path with a larger cap, is stored
byte for byte, and is shown as one `<img>` with pins laid over it.**

1. **Upload.** `POST …/maps/{id}/image`, one multipart field `file`, the same use-case
   shape as the portrait: check the type by its bytes, store, update the row, delete the
   previous file. PNG, JPEG and WebP only. SVG is refused: it can carry script.
2. **Size.** The cap is 25 MB for map images. Banners and portraits stay at 10 MB.
3. **No server-side processing.** The server does not decode, resize, re-encode or strip
   metadata. The bytes go back only to the GM who uploaded them.
4. **Serving.** The owner-only API route and versioned URL used for portraits. The SPA
   fetches with its bearer token and shows a blob URL.
5. **Replacing.** A new image keeps every marker, because positions are fractions
   (ADR-0032, decision 4). Before uploading, the client compares the old and the new
   aspect ratio and warns when they differ by more than about 1%: pins will have moved
   off their features.
6. **Rendering.** `react-zoom-pan-pinch` wraps one `<img>`. Each marker is a `<button>`
   positioned at `left: x%`, `top: y%` and scaled against the zoom so it keeps its size
   on screen. These positions are the computed inline styles
   [ADR-0004](adr-0004-css-modules-over-tailwind.md) allows.
7. **Placing and moving.** A click or drop is converted to a fraction from the image's
   bounding box. Markers are also reachable and movable from the keyboard.

## Consequences

### Positive

- **POS-001**: No new upload code path, no image library and no background job. The
  portrait pipeline is reused with one constant changed.
- **POS-002**: The server never decodes an image, so a decompression bomb has nothing to
  explode in.
- **POS-003**: Pins are buttons. Focus order, keyboard activation and screen-reader
  names come from the platform, not from a canvas workaround.
- **POS-004**: One small MIT dependency, about 18 KB gzipped.

### Negative

- **NEG-001**: A very large map can exhaust memory on a phone, and the tab reloads. There
  is no smaller display copy. Revisit trigger in ALT-001.
- **NEG-002**: Metadata in the file (EXIF, including location on a photographed map) is
  kept. It is exposed to nobody but the uploader today; it must be stripped before any
  map is ever shared or exported to another person.
- **NEG-003**: A crop or a new margin moves pins off their features. The warning tells
  the GM; nothing realigns them.
- **NEG-004**: 25 MB per image counts against the storage quotas of
  [ADR-0028](adr-0028-safety-without-surveillance.md) faster than documents do.
- **NEG-005**: The whole image downloads before anything shows. PRIN-003 holds for
  interactions once loaded, not for the first paint of a 25 MB map on a slow link.
- **NEG-006**: Polygons, lines and clustering would not come free with this library.

## Alternatives Considered

- **ALT-001: A downscaled display copy made on the server (long edge about 4096 px),
  or tiles.** Solves NEG-001 and NEG-005. Needs an image library, a decompression limit,
  a second stored file and background work. Deferred. Revisit when a GM reports a map
  that will not open on a phone, or when maps are used at the table on mobile.
- **ALT-002: Leaflet with `CRS.Simple` and `react-leaflet`.** The usual choice for image
  maps, and it brings shapes and clustering. Larger, its coordinates are pixels unless
  bounds are forced to a unit square, and `react-leaflet` is under the Hippocratic
  licence, which is not OSI-approved. Revisit if ADR-0032 ALT-004 (shapes) is taken up.
- **ALT-003: Konva, OpenLayers or MapLibre.** They draw markers on a canvas, which is
  not keyboard reachable, and the last two are built for geographic tiles. Rejected.
- **ALT-004: OpenSeadragon.** Built for deep-zoom tiles; its single-image source is
  documented as slow on big images. It is the tiling option of ALT-001, not a start.
- **ALT-005: Hand-written pan and zoom.** No dependency, and wheel, pinch, inertia and
  bounds are each a small bug farm. Rejected for 18 KB.
- **ALT-006: Pixel coordinates.** Break on every resolution change unless every marker
  is rescaled. Rejected by ADR-0032, decision 4.
- **ALT-007: Supabase Storage with signed URLs and image transformations.** Files are on
  local disk behind `FileStore` ([ADR-0017](adr-0017-import-sources.md)); transforms are
  a paid tier and cap output at 3000 px. Rejected.

## Implementation Notes

- **IMP-001**: `application/maps/` mirrors `application/cast/portrait.py`, including
  deleting the new file when the row update fails. `domain/campaigns/images.py`
  `image_type` is reused as is.
- **IMP-002**: A `MAX_MAP_IMAGE_BYTES` constant in `composition.py` beside
  `MAX_IMAGE_BYTES`. `413` and `415` as for other uploads.
- **IMP-003**: Deleting a map deletes its file, as deleting a character deletes its
  portrait.
- **IMP-004**: Frontend reuses `apiBlob` and the `usePortrait` pattern. The aspect check
  reads `naturalWidth` and `naturalHeight` of the loaded image and of the chosen file.
- **IMP-005**: The click-to-fraction conversion is a pure function with a unit test.
- **IMP-006**: Story #177. Display copy or tiling: #180.
- **IMP-007**: Pin drawings are 24 silhouettes from game-icons.net (Lorc, Delapouite),
  copied as path data into `domains/maps/model/icons.ts`, no package. They are CC BY 3.0:
  the credit line under the icon picker is a licence condition. Chosen over Lucide and
  Tabler (ISC/MIT, no credit, but no cave, ruins, dungeon or village) and RPG Awesome (a
  font, mostly weapons). A pin is 40px with a 26px drawing.

## References

- **REF-001**: [ADR-0032](adr-0032-gm-reference-atlas.md).
- **REF-002**: [ADR-0004](adr-0004-css-modules-over-tailwind.md): computed inline
  styles.
- **REF-003**: [ADR-0017](adr-0017-import-sources.md),
  [ADR-0013](adr-0013-postgres-for-local-and-hosted.md) CON-005: the `FileStore` port.
- **REF-004**: [ADR-0028](adr-0028-safety-without-surveillance.md): quotas and limits.
- **REF-005**: [API contract](../api-contract.md): image upload rules for banner and
  portrait.
- **REF-006**: `react-zoom-pan-pinch` (npm, MIT); Leaflet `CRS.Simple` guide
  (leafletjs.com/examples/crs-simple/crs-simple.html).
