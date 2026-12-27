/** Shapes the atlas renders (ADR-0032). Mirrors docs/data-model.md (Map, Map marker). */

export type MapSummary = {
  id: number;
  name: string;
  /** Full API path of the image, or null before one is uploaded. */
  imageUrl: string | null;
};

export type TargetType = "character" | "faction" | "map" | "region";

export type Marker = {
  id: number;
  /** Fractions of the image's width and height, 0 to 1, so a pin survives a new resolution. */
  x: number;
  y: number;
  title: string;
  description: string | null;
  /** GM-private (DEC-004). */
  notes: string | null;
  icon: string | null;
  color: string | null;
  /** Free labels: filtered by in the viewer, and part of what Quillbert can cite (ADR-0034). */
  tags: string[];
  targetType: TargetType | null;
  targetId: number | null;
};

/** What the API accepts as a map image (the server checks the bytes too). */
export const MAP_IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp"];
export const MAP_IMAGE_MAX_BYTES = 25 * 1024 * 1024;

/** `tags` with `raw` added, tidied as the server tidies it; unchanged when empty or already there. */
export const withTag = (tags: string[], raw: string) => {
  const tag = raw.trim().replace(/\s+/g, " ");
  return tag && !tags.includes(tag) ? [...tags, tag] : tags;
};

type Box = { left: number; top: number; width: number; height: number };

const clamp = (value: number) => Math.min(1, Math.max(0, value));

/** A viewport point as a fraction of the image drawn in `box` (its bounding rect, zoom included). */
export const toFraction = (clientX: number, clientY: number, box: Box) => ({
  x: clamp((clientX - box.left) / box.width),
  y: clamp((clientY - box.top) / box.height),
});

/** True when two images differ in shape enough for pins to drift off their features (ADR-0033). */
export const aspectChanged = (a: { width: number; height: number }, b: { width: number; height: number }) =>
  Math.abs(a.width / a.height / (b.width / b.height) - 1) > 0.01;
