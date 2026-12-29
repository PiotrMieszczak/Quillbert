import { fetchAdventures } from "../api/adventures";
import { deskOf, draftOf, fill, NEW } from "./desk";
import { waitsInChat } from "./draftFromChat";
import { ADVENTURE_STATUSES, emptyAdventure, HOOK_KINDS, isSavedId, MOST, newHook, newScene, sceneName, withoutIdeaWord, type AdventureDraft, type WrittenHook, type WrittenScene } from "./written";

type Result = { text: string; failed: boolean };
const failed = (text: string): Result => ({ text, failed: true });

/** Finds the ids of the campaign's records with exactly this name. */
export type FindIds = (type: "character" | "faction" | "region", name: string) => Promise<{ id: string }[]>;

type Fields = Record<string, unknown>;
type Check = (value: unknown) => boolean;
const text =
  (most: number): Check =>
  (value) =>
    typeof value === "string" && value.length <= most;
const flag: Check = (value) => typeof value === "boolean";
const oneOf =
  (words: readonly string[]): Check =>
  (value) =>
    words.includes(value as string);
const list =
  (each: Check): Check =>
  (value) =>
    Array.isArray(value) && value.every(each);
const fields =
  (known: Record<string, Check>, needed?: string): Check =>
  (value) =>
    typeof value === "object" && value !== null && !Array.isArray(value) && (!needed || needed in value) && Object.entries(value).every(([key, given]) => Object.hasOwn(known, key) && known[key](given));

const SCENE = { title: text(MOST.short), purpose: text(MOST.short), summary: text(MOST.long), readAloud: text(MOST.story), place: text(MOST.short), isOptional: flag };
const HOOK = { text: text(MOST.long), kind: oneOf(HOOK_KINDS), motivation: text(MOST.short), isProactive: flag };
const named = list(fields({ name: text(MOST.short), role: text(MOST.short) }, "name"));
const number: Check = (value) => Number.isInteger(value);

/** The tool's arguments, as the server offers them (backend prompts/tools.py). */
const EDIT: Record<string, Check> = {
  adventure: text(MOST.short),
  title: text(MOST.short),
  status: oneOf(ADVENTURE_STATUSES),
  levelRange: text(MOST.levels),
  place: text(MOST.short),
  premise: text(MOST.story),
  background: text(MOST.story),
  timeline: text(MOST.story),
  addScenes: list(fields({ ...SCENE, after: text(MOST.short), gmNotes: text(MOST.story) }, "title")),
  changeScenes: list(fields({ ...SCENE, scene: text(MOST.short), addToGmNotes: text(MOST.story) }, "scene")),
  sceneOrder: list(text(MOST.short)),
  removeScenes: list(text(MOST.short)),
  addHooks: list(fields(HOOK, "text")),
  changeHooks: list(fields({ ...HOOK, number }, "number")),
  removeHooks: list(number),
  endings: list(text(MOST.long)),
  addCharacters: named,
  addFactions: named,
};

/** A change that cannot be made as asked: the form stays as it is. */
class Refused extends Error {}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

function sceneAt(scenes: WrittenScene[], name: string): number {
  const by = (is: (scene: WrittenScene, at: number) => boolean) => scenes.flatMap((scene, at) => (is(scene, at) ? [at] : []));
  const found = by((scene, at) => same(sceneName(scene, at), name));
  if (found.length === 1) return found[0];
  throw new Refused(found.length ? `${found.length} scenes are called ${name}. Give them different titles first.` : `There is no scene called ${name}.`);
}

/** The text and flags given; blank text counts as "leave it". */
const given = (from: Fields, keys: readonly string[]): Record<string, string & boolean> => {
  const set: Record<string, unknown> = {};
  for (const key of keys) {
    const value = from[key];
    if (typeof value === "string" ? value.trim() : typeof value === "boolean") set[key] = typeof value === "string" ? withoutIdeaWord(value) : value;
  }
  // Checked against EDIT, so each field has its own type.
  return set as Record<string, string & boolean>;
};

/** The model often repeats what is there; only what differs is its idea. */
const changedKeys = (set: object, before: object) => Object.entries(set).flatMap(([key, value]) => (value === (before as Fields)[key] ? [] : [key]));

/** Applies a call's changes to a draft. `missing` collects names no record has. */
async function apply(draft: AdventureDraft, args: Fields, find: FindIds): Promise<{ draft: AdventureDraft; ideas: string[]; scene: string | null; missing: string[] }> {
  const ideas: string[] = [];
  const missing: string[] = [];
  const items = (key: string) => (args[key] ?? []) as Fields[];
  const idFor = async (type: "character" | "faction" | "region", name: unknown) => {
    if (typeof name !== "string" || !name.trim()) return null;
    const ids = await find(type, name.trim());
    if (ids.length === 1) return ids[0].id;
    missing.push(ids.length ? `${ids.length} records are named ${name.trim()}` : `nothing is named ${name.trim()}`);
    return null;
  };

  const own = given(args, ["title", "status", "levelRange", "premise", "background", "timeline"]);
  const next: AdventureDraft = { ...draft, ...own };
  ideas.push(...changedKeys(own, draft));
  const region = await idFor("region", args.place);
  if (region) {
    next.regionId = region;
    ideas.push("place");
  }

  let scenes = [...draft.scenes];
  let open: string | null = null;
  // Every name means the scene as it is on screen now, so look them all up before renaming any.
  const changes = items("changeScenes").map((change) => ({ change, id: scenes[sceneAt(scenes, change.scene as string)].id }));
  const removed = new Set(((args.removeScenes ?? []) as string[]).map((name) => scenes[sceneAt(scenes, name)].id));
  const before = scenes;
  for (const { change, id } of changes) {
    const at = scenes.findIndex((scene) => scene.id === id);
    const set: Partial<WrittenScene> = given(change, ["title", "purpose", "summary", "readAloud", "isOptional"]);
    const place = await idFor("region", change.place);
    if (place) set.regionId = place;
    const note = typeof change.addToGmNotes === "string" ? withoutIdeaWord(change.addToGmNotes) : "";
    if (note) set.gmNotes = [scenes[at].gmNotes.trim(), note].filter(Boolean).join("\n\n");
    ideas.push(...changedKeys(set, scenes[at]).map((key) => `${id}.${key}`));
    scenes = scenes.with(at, { ...scenes[at], ...set });
    open = id;
  }
  /** By the name on screen, or the new name this call gave it. */
  const named = (name: string) => {
    const old = before.flatMap((scene, at) => (same(sceneName(scene, at), name) ? [scene.id] : []));
    return old.length === 1 && scenes.some(({ id }) => id === old[0]) ? scenes.findIndex(({ id }) => id === old[0]) : sceneAt(scenes, name);
  };
  for (const added of items("addScenes")) {
    const set: Partial<WrittenScene> = given(added, ["title", "purpose", "summary", "readAloud", "gmNotes", "isOptional"]);
    const place = await idFor("region", added.place);
    if (place) set.regionId = place;
    const scene = newScene(set);
    const after = typeof added.after === "string" ? added.after.trim() : "";
    const at = !after ? scenes.length : same(after, "start") ? 0 : named(after) + 1;
    scenes = scenes.toSpliced(at, 0, scene);
    ideas.push(...Object.keys(set).map((key) => `${scene.id}.${key}`));
    open ??= scene.id;
  }
  const order = [...new Set(((args.sceneOrder ?? []) as string[]).map((name) => scenes[named(name)].id))];
  if (order.length) {
    // Scenes left out of the order keep their places.
    const queue = order.map((id) => scenes.find((scene) => scene.id === id)!);
    scenes = scenes.map((scene) => (order.includes(scene.id) ? queue.shift()! : scene));
    ideas.push("sceneOrder");
  }
  if (removed.size) {
    scenes = scenes.filter(({ id }) => !removed.has(id));
    ideas.push("sceneOrder");
  }
  if (scenes.length > MOST.scenes) throw new Refused(`An adventure takes up to ${MOST.scenes} scenes.`);
  next.scenes = scenes;

  let hooks = [...draft.hooks];
  const hookAt = (at: unknown) => {
    const hook = draft.hooks[(at as number) - 1];
    if (!hook) throw new Refused(`There is no hook ${String(at)}.`);
    return hook.id;
  };
  for (const change of items("changeHooks")) {
    const id = hookAt(change.number);
    const set: Partial<WrittenHook> = { ...given(change, ["text", "motivation", "isProactive"]), ...(change.kind ? { kind: change.kind as WrittenHook["kind"] } : {}) };
    hooks = hooks.map((hook) => (hook.id === id ? { ...hook, ...set } : hook));
    ideas.push(`${id}.hook`);
  }
  const dropped = new Set(((args.removeHooks ?? []) as number[]).map(hookAt));
  if (dropped.size) {
    hooks = hooks.filter(({ id }) => !dropped.has(id));
    ideas.push("hooks");
  }
  for (const added of items("addHooks")) {
    const set: Partial<WrittenHook> = { ...given(added, ["text", "motivation", "isProactive"]), ...(added.kind ? { kind: added.kind as WrittenHook["kind"] } : {}) };
    if (!set.text) continue;
    const hook = newHook(set);
    hooks.push(hook);
    ideas.push(`${hook.id}.hook`);
  }
  if (hooks.length > MOST.hooks) throw new Refused(`An adventure takes up to ${MOST.hooks} hooks.`);
  next.hooks = hooks;

  if (Array.isArray(args.endings)) {
    next.endings = (args.endings as string[]).map((ending) => ending.trim()).filter(Boolean).slice(0, MOST.endings);
    ideas.push("endings");
  }
  for (const [key, type, into] of [
    ["addCharacters", "character", "characters"],
    ["addFactions", "faction", "factions"],
  ] as const) {
    for (const { name, role } of items(key)) {
      const id = await idFor(type, name);
      if (!id) continue;
      const part = typeof role === "string" ? role.trim() : "";
      const there = next[into].find((one) => one.id === id);
      next[into] = there ? next[into].map((one) => (one.id === id ? { id, role: part || one.role } : one)) : [...next[into], { id, role: part }];
      ideas.push(`${type}.${id}`);
    }
    if (next[into].length > MOST.involved) throw new Refused(`An adventure takes up to ${MOST.involved} ${into}.`);
  }
  return { draft: next, ideas, scene: open && scenes.some(({ id }) => id === open) ? open : null, missing };
}

/** The model sometimes sends a new scene's fields beside `addScenes` instead of in it. Only a new
 *  scene has an `after`, so with one there they can mean nothing else. */
function mended(args: unknown): unknown {
  if (typeof args !== "object" || args === null || !("after" in args)) return args;
  const { after, ...rest } = args as Fields;
  if (Array.isArray(rest.addScenes)) {
    const [first, ...more] = rest.addScenes as Fields[];
    return first ? { ...rest, addScenes: [{ after, ...first }, ...more] } : args;
  }
  const scene: Fields = { after };
  for (const key of [...Object.keys(SCENE), "gmNotes"]) {
    if (key in rest) scene[key] = rest[key];
    delete rest[key];
  }
  return { ...rest, addScenes: [scene] };
}

/** `edit_adventure_draft`: fills changes into a written adventure's form, unsaved. `openId` is
 *  the adventure on screen, or "new" for one being written. */
export async function editAdventureFromChat(campaignId: string, sent: unknown, find: FindIds, openId: string | null, show: (place: string) => void): Promise<Result> {
  const args = mended(sent);
  if (!fields(EDIT)(args)) return failed("Quillbert’s changes to the adventure were not what the form takes, so nothing changed. Ask again.");
  const { adventure: name, ...changes } = args as Fields & { adventure?: string };
  if (Object.keys(changes).length === 0) return failed("Quillbert sent no changes to the adventure. Ask again.");
  const nothing = (why: string) => failed(`${why} Nothing changed.`);
  try {
    let id = openId;
    let base = openId === NEW ? (deskOf(campaignId, NEW)?.draft ?? emptyAdventure()) : null;
    const wanted = name?.trim() ?? "";
    if (openId !== NEW || (wanted && !same(wanted, base!.title))) {
      const all = await fetchAdventures(campaignId);
      const titleOf = (one: (typeof all)[number]) => [one.title, deskOf(campaignId, one.id)?.draft.title ?? one.title];
      const found = wanted ? all.filter((one) => titleOf(one).some((title) => same(title, wanted))) : all.filter((one) => one.id === openId);
      if (found.length === 0 && waitsInChat(campaignId, wanted)) return nothing(`${wanted} is still a draft in this chat. Press Create or Edit on page on its card, then ask again.`);
      if (found.length === 0) return nothing(wanted ? `No written adventure is called ${wanted}.` : "Open one of your written adventures first.");
      // Two of one title: the one on screen is the one meant.
      const one = found.length === 1 ? found[0] : found.find((each) => each.id === openId);
      if (!one) return nothing(`${found.length} adventures are called ${wanted}. Open the one you mean.`);
      id = one.id;
      base = draftOf(one);
    }
    const desk = deskOf(campaignId, id!);
    const start = desk?.draft ?? base!;
    const changed = await apply(start, changes, find);
    if (JSON.stringify(changed.draft) === JSON.stringify(start)) return nothing(changed.missing.length ? `In this campaign ${changed.missing.join(", and ")}.` : "The adventure already reads that way.");
    // The GM may have written on while the names were looked up.
    if (deskOf(campaignId, id!)?.draft !== desk?.draft) return nothing("You were writing in the adventure, so Quillbert left it alone. Ask again.");
    const saved = changed.scene !== null && isSavedId(changed.scene);
    fill(campaignId, id!, base!, { draft: changed.draft, ideas: changed.ideas, scene: saved ? null : changed.scene });
    show(`adventures/${id}${saved ? `?scene=${changed.scene}` : ""}`);
    const left = changed.missing.length ? ` In this campaign ${changed.missing.join(", and ")}, so that was left out.` : "";
    return { text: `Changed ${changed.draft.title.trim() || "the new adventure"} on the page. Not saved yet.${left}`, failed: false };
  } catch (error) {
    if (error instanceof Refused) return nothing(error.message);
    return nothing("Couldn’t look that up. Check your connection and ask again.");
  }
}
