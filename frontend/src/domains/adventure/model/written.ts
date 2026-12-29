import type { HookKind } from "./types";

/** A written adventure (ADR-0054): saved whole, with its hooks, scenes and cast. The uploaded
 *  ones, which Quillbert only checks, are in types.ts. */
export const ADVENTURE_STATUSES = ["draft", "ready", "running", "completed", "abandoned"] as const;
export type AdventureStatus = (typeof ADVENTURE_STATUSES)[number];
export const ADVENTURE_STATUS_LABEL: Record<AdventureStatus, string> = {
  draft: "Draft",
  ready: "Ready",
  running: "Running",
  completed: "Completed",
  abandoned: "Abandoned",
};

export const HOOK_KINDS: HookKind[] = ["social", "investigation", "exploration", "combat"];


/** Ids are text. A hook or scene that is not saved yet has one that is no number ("new-3"). */
export type WrittenHook = { id: string; text: string; kind: HookKind; motivation: string; isProactive: boolean };
export type WrittenScene = {
  id: string;
  title: string;
  /** The beat's label in the layout: "Setback". */
  purpose: string;
  summary: string;
  readAloud: string;
  gmNotes: string;
  regionId: string | null;
  isOptional: boolean;
};
/** A character or faction in it, and its part there. */
export type Involved = { id: string; role: string };

/** Blank text is "", never null. */
export type Adventure = {
  id: string;
  title: string;
  status: AdventureStatus;
  premise: string;
  background: string;
  timeline: string;
  notes: string;
  levelRange: string;
  regionId: string | null;
  endings: string[];
  hooks: WrittenHook[];
  scenes: WrittenScene[];
  characters: Involved[];
  factions: Involved[];
  /** The generated document Quillbert cites and checks. */
  sourceId: string | null;
};
export type AdventureDraft = Omit<Adventure, "id" | "sourceId">;

export const ADVENTURE_TEXT = ["premise", "background", "timeline", "notes", "levelRange"] as const;
/** The longest value and list the server takes. */
export const MOST = { short: 120, long: 2000, story: 20000, levels: 40, hooks: 20, scenes: 60, endings: 20, involved: 60 } as const;

let made = 0;
const newId = () => `new-${++made}`;
export const isSavedId = (id: string) => /^\d+$/.test(id);

export const newScene = (some: Partial<WrittenScene> = {}): WrittenScene => ({
  title: "",
  purpose: "",
  summary: "",
  readAloud: "",
  gmNotes: "",
  regionId: null,
  isOptional: false,
  ...some,
  id: newId(),
});
export const newHook = (some: Partial<WrittenHook> = {}): WrittenHook => ({ text: "", kind: "social", motivation: "", isProactive: false, ...some, id: newId() });

/** The chat opens an idea with "Idea:". In a field the page marks it, and nobody reads that word out. */
export const withoutIdeaWord = (text: string) => text.trim().replace(/^idea:\s*/i, "");

/** Starting layouts: the beats of a known adventure shape, each an empty scene to write or drop. */
export const LAYOUTS = [
  { id: "five-room", name: "Five-room dungeon", about: "One place, played in an evening.", beats: ["Entrance", "Obstacle", "Setback", "Climax", "Reward"] },
  { id: "mystery", name: "Five-node mystery", about: "Clues in any order, then the truth.", beats: ["Hook", "Point of interest", "Point of interest", "Point of interest", "Reveal"] },
  { id: "quest", name: "The quest", about: "A task taken on, and what it costs.", beats: ["Hook", "Acquisition", "Challenges", "Complications", "Closure"] },
  { id: "empty", name: "Empty", about: "No scenes. Add them as you go.", beats: [] },
] as const;

export const emptyAdventure = (beats: readonly string[] = []): AdventureDraft => ({
  title: "",
  status: "draft",
  premise: "",
  background: "",
  timeline: "",
  notes: "",
  levelRange: "",
  regionId: null,
  endings: [],
  hooks: [],
  scenes: beats.map((purpose) => newScene({ purpose })),
  characters: [],
  factions: [],
});

/** What a scene is called while it has no title: its beat, which is what a save writes. */
export const sceneName = (scene: Pick<WrittenScene, "title" | "purpose">, at: number) => scene.title.trim() || scene.purpose.trim() || `Scene ${at + 1}`;

/** Moves one item by `by` places; out of range, the list stays. */
export function moved<T>(list: T[], at: number, by: number): T[] {
  const to = at + by;
  if (to < 0 || to >= list.length) return list;
  const next = [...list];
  next.splice(to, 0, ...next.splice(at, 1));
  return next;
}
