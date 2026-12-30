import { resolveAdventure } from "./draftFromChat";
import { placeOf, type Place, type Review } from "./types";
import { emptyAdventure, MOST, newHook, newScene, type AdventureDraft } from "./written";

/** A checked adventure in parts, with the picked fixes worked in (ADR-0057). `outline` is what the
 *  file says, null for an adventure written here; every change is Quillbert's idea. */
export type Rewrite = { outline: Outline | null; changes: Change[] };
/** `at` is where the file says it; null when it does not say so in those words. */
type Part = { text: string; at: Place | null };
type Named = { name: string; role: string };
export type Outline = {
  title: Part;
  premise: Part | null;
  background: Part | null;
  timeline: Part | null;
  levels: Part | null;
  place: Part | null;
  /** What the file says before its first scene. */
  opening: string;
  isOpeningCut: boolean;
  /** `words` are the file's own for the whole scene. */
  scenes: { title: string; at: Place; purpose: string; summary: string; readAloud: string; words: string; isCut: boolean }[];
  characters: Named[];
  factions: Named[];
};
export type Change = {
  /** Positions in the fixes sent. */
  fixes: number[];
  part: "premise" | "background" | "timeline" | "summary" | "read_aloud" | "scene";
  /** The scene it changes, or the one a new scene follows; null is before the first. */
  scene: number | null;
  title: string | null;
  text: string;
};

/** What stands beside a field until the GM saves: where its text is from, and how it read before a
 *  fix. Keyed like a desk's ideas. */
export type FieldNotes = Record<string, { from?: string; before?: string }>;
export type Filled = { draft: AdventureDraft; ideas: string[]; notes: FieldNotes; scene: string | null };

const inFile = (place: Place) => placeOf(place).replace("Your", "your");
const from = (place: Place) => ({ from: `From ${inFile(place)}` });
const summedUp = (place: Place) => ({ from: `Summed up from ${inFile(place)}` });

/** The draft with the changes in it. `scenes` are named by their place in the draft given. */
export function withChanges(draft: AdventureDraft, changes: Change[], notes: FieldNotes = {}): Filled {
  const next = { ...draft };
  const said: FieldNotes = { ...notes };
  const ideas: string[] = [];
  const set = (key: string, before: string) => {
    ideas.push(key);
    said[key] = before ? { before } : {};
  };
  let scenes = [...draft.scenes];
  const first: { at: number; id: string }[] = [];
  /** The last scene put after each one, so two new ones keep their order. */
  const lastAfter = new Map<string, string>();
  for (const { part, scene, title, text } of changes) {
    if (part === "scene") {
      const added = newScene({ title: title ?? "", summary: text.slice(0, MOST.long) });
      const follows = scene === null ? "" : (draft.scenes[scene]?.id ?? "");
      const after = lastAfter.get(follows) ?? follows;
      scenes = scenes.toSpliced(after ? scenes.findIndex(({ id }) => id === after) + 1 : 0, 0, added);
      lastAfter.set(follows, added.id);
      ideas.push(`${added.id}.title`, `${added.id}.summary`);
      first.push({ at: scene === null ? -1 : scene + 0.5, id: added.id });
    } else if (part === "summary" || part === "read_aloud") {
      const old = scene === null ? undefined : draft.scenes[scene];
      const key = part === "summary" ? "summary" : "readAloud";
      if (!old || old[key] === text) continue;
      set(`${old.id}.${key}`, old[key]);
      scenes = scenes.map((one) => (one.id === old.id ? { ...one, [key]: text } : one));
      first.push({ at: scene!, id: old.id });
    } else if (draft[part] !== text) {
      set(part, draft[part]);
      next[part] = text;
    }
  }
  next.scenes = scenes;
  return { draft: next, ideas, notes: said, scene: first.sort((a, b) => a.at - b.at)[0]?.id ?? null };
}

/** Hooks the GM ticked among Quillbert's ideas. */
export function withHooks(filled: Filled, texts: string[]): Filled {
  const hooks = texts.map((text) => newHook({ text: text.slice(0, MOST.long) }));
  return { ...filled, draft: { ...filled.draft, hooks: [...filled.draft.hooks, ...hooks].slice(0, MOST.hooks) }, ideas: [...filled.ideas, ...hooks.map(({ id }) => `${id}.hook`)] };
}

const CUT = "\n\nThe rest is in your file.";
const FIXED = "A fix you picked changes this scene. Where the two disagree, go by the text above.\n\n";
/** The file's own words, cut to what a field holds; a cut always says so. */
function quoted(head: string, words: string, isCut: boolean) {
  const room = MOST.story - head.length - CUT.length;
  return head + words.slice(0, room) + (isCut || words.length > room ? CUT : "");
}

type Records = Parameters<typeof resolveAdventure>[1];

/** An uploaded adventure as a new one: every scene of the check in its order, each with the file's
 *  own words in its GM notes. The hooks and endings are the check's. */
export function adventureFromFile(review: Review, { outline, changes }: Rewrite & { outline: Outline }, ideas: string[], records: Records): Filled {
  const notes: FieldNotes = {};
  const guessed: string[] = [];
  const mark = (key: string, part: Part | null, source: typeof from) => {
    if (!part?.text) return;
    if (part.at) notes[key] = source(part.at);
    else guessed.push(key);
  };
  mark("title", outline.title, from);
  mark("levelRange", outline.levels, from);
  for (const key of ["premise", "background", "timeline"] as const) mark(key, outline[key], summedUp);

  const scenes = outline.scenes.map(({ at, words, isCut, title, purpose, summary, readAloud }, index) => {
    const isFixed = changes.some(({ part, scene }) => scene === index && part !== "scene");
    const scene = newScene({ title: title.slice(0, MOST.short), purpose, summary, readAloud, gmNotes: quoted(`${isFixed ? FIXED : ""}From ${inFile(at)}:\n\n`, words, isCut) });
    notes[`${scene.id}.title`] = from(at);
    if (purpose) notes[`${scene.id}.purpose`] = { from: "Quillbert’s word for it" };
    if (summary) notes[`${scene.id}.summary`] = summedUp(at);
    if (readAloud) notes[`${scene.id}.readAloud`] = from(at);
    return scene;
  });
  const hooks = review.hooks.slice(0, MOST.hooks).map(({ title, draw, kind, quote }) => {
    const hook = newHook({ text: `${title}. ${draw}`.slice(0, MOST.long), kind });
    notes[`${hook.id}.hook`] = summedUp(quote);
    return hook;
  });
  if (review.endings.length) notes.endings = { from: "Named in your file" };

  const { draft, missing } = resolveAdventure(
    {
      draft: {
        ...emptyAdventure(),
        title: (outline.title.text || review.filename.replace(/\.(pdf|docx?|md|txt)$/i, "")).slice(0, MOST.short),
        levelRange: outline.levels?.text ?? "",
        premise: outline.premise?.text ?? "",
        background: outline.background?.text ?? "",
        timeline: outline.timeline?.text ?? "",
        hooks,
        scenes,
        endings: review.endings.slice(0, MOST.endings).map(({ title }) => title),
      },
      place: outline.place?.text ?? "",
      scenePlaces: {},
      hookFor: {},
      characters: outline.characters,
      factions: outline.factions,
      sources: {},
    },
    records,
  );
  if (draft.regionId) mark("place", outline.place, from);
  for (const { id } of draft.characters) notes[`character.${id}`] = { from: "Named in your file" };
  for (const { id } of draft.factions) notes[`faction.${id}`] = { from: "Named in your file" };
  // Names the campaign has no record of would be lost, so they are written down.
  const names = missing.length ? `In your file, not linked to your campaign:\n${missing.map(({ name, role }) => `- ${name}${role ? `, ${role}` : ""}`).join("\n")}\n\n` : "";
  draft.notes = outline.opening ? quoted(`${names}From your file, before the first scene:\n\n`, outline.opening, outline.isOpeningCut) : names.trim();

  const filled = withChanges(draft, changes, notes);
  return withHooks({ ...filled, ideas: [...guessed.filter((key) => !filled.ideas.includes(key)), ...filled.ideas] }, ideas);
}

/** The fixes sent that no change works in, by their place in the list sent. */
export const leftOut = (rewrite: Rewrite, sent: number) => [...Array(sent).keys()].filter((at) => !rewrite.changes.some(({ fixes }) => fixes.includes(at)));

