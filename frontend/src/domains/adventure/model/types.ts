/** A review of one uploaded adventure (ADR-0053). Quotes are the file's own words; `idea` and
 *  `ideas` are Quillbert's, never facts. */

export type Place = { pageFrom: number | null; pageTo: number | null; heading: string | null };
export type Quote = Place & { text: string };

export type HookKind = "combat" | "exploration" | "investigation" | "social";
export type HoleKind = "contradiction" | "motive" | "one_way" | "dead_end" | "timing";

export type Hook = { title: string; kind: HookKind; draw: string; missing: string | null; quote: Quote };
export type Hole = {
  kind: HoleKind;
  problem: string;
  quotes: Quote[];
  idea: string | null;
  /** Position in `scenes`; null when it belongs to none. */
  scene: number | null;
};

export type Review = {
  documentId: string;
  filename: string;
  /** Pages the file's reading could not make out. */
  unreadable: number;
  /** `at.text` runs from the scene's opening words to the next scene; `start` is where it opens in
   *  the text read, which only the server uses. */
  scenes: { title: string; at: Quote; start: number }[];
  hooks: Hook[];
  /** Worst first. */
  holes: Hole[];
  endings: { title: string; quote: Quote }[];
  ideas: string[];
};

/** Both ends included; null is open. */
export type Pages = { from: number | null; to: number | null };
export const ALL_PAGES: Pages = { from: null, to: null };

export const HOLE_LABEL: Record<HoleKind, string> = {
  contradiction: "Contradiction",
  motive: "Missing motive",
  one_way: "Only one way forward",
  dead_end: "Dead end",
  timing: "Timing that doesn’t work",
};
export const HOOK_LABEL: Record<HookKind, string> = {
  combat: "Combat",
  exploration: "Exploration",
  investigation: "Investigation",
  social: "Social",
};

/** "Your file, page 3". The heading only stands in for a missing page: it names where the passage
 *  begins, which may be a section before the quote. */
export function placeOf({ pageFrom, pageTo, heading }: Place): string {
  if (pageFrom === null) return heading ? `Your file, “${heading}”` : "Your file";
  return pageTo !== null && pageTo !== pageFrom ? `Your file, pages ${pageFrom} to ${pageTo}` : `Your file, page ${pageFrom}`;
}

export type FindingKind = "scene" | "hook" | "hole" | "ending";
/** One thing on the page, by its place in the review from 1: `?finding=hole-2`. */
export type Finding = { kind: FindingKind; at: number };

export const findingKey = ({ kind, at }: Finding) => `${kind}-${at + 1}`;

/** The finding an address names, or null when this review has none such. */
export function findingIn(review: Review, key: string | null): Finding | null {
  const match = /^(scene|hook|hole|ending)-(\d{1,3})$/.exec(key ?? "");
  if (!match) return null;
  const kind = match[1] as FindingKind;
  const at = Number(match[2]) - 1;
  const listed = { scene: review.scenes, hook: review.hooks, hole: review.holes, ending: review.endings }[kind];
  return at in listed ? { kind, at } : null;
}

/** What the GM ticked to use, by place in `holes` and in `ideas`. */
export type Picked = { holes: number[]; ideas: number[] };
export const NONE_PICKED: Picked = { holes: [], ideas: [] };

/** What to show first: the scene of the worst hole, else the first scene. */
export function firstOpen(review: Review): Finding | null {
  const scene = review.holes.find((hole) => hole.scene !== null)?.scene ?? 0;
  return scene in review.scenes ? { kind: "scene", at: scene } : null;
}

/** "62 pages read, all of them", or the range the GM chose, and what could not be read. */
export function pagesRead(pages: Pages, count: number | null, unreadable: number): string {
  const ranged = pages.from !== null || pages.to !== null;
  const read = ranged
    ? `Pages ${pages.from ?? 1} to ${pages.to ?? count ?? "the end"} read`
    : count === null
      ? "Read whole"
      : count === 1
        ? "1 page read"
        : `${count} pages read${unreadable ? "" : ", all of them"}`;
  if (!unreadable) return read;
  // The file's reading does not say which pages these are, so a range can only say "in the file".
  return `${read}. ${unreadable} ${unreadable === 1 ? "page" : "pages"}${ranged ? " of the file" : ""} could not be read, so a clue there is missing here`;
}
