import { leavingLosesWork } from "../../../lib/screenView";
import { checkDocument } from "../api/checkDocument";
import { makeAdventure } from "../api/makeAdventure";
import { deskOf, isDirty, NEW } from "./desk";
import { checkOf, pick } from "./store";
import { ALL_PAGES, findingIn, findingKey, type Pages } from "./types";
import type { Adventure } from "./written";

type Result = { text: string; failed: boolean };
/** A file as the chat may name it. */
export type NamedFile = { id: string; name: string; ready: boolean };

const failed = (text: string): Result => ({ text, failed: true });
const given = (args: unknown) => (typeof args === "object" && args !== null ? args : {}) as Record<string, unknown>;
const pageIn = (value: unknown) => (Number.isInteger(value) && (value as number) > 0 ? (value as number) : null);

const plain = (name: string) => name.trim().toLowerCase().replace(/\.(pdf|docx?|md|txt)$/, "");

/** The files a name means: the exact one, whatever its capitals and ending, or else those that
 *  hold it. */
export function filesNamed(files: NamedFile[], name: string): NamedFile[] {
  const wanted = plain(name);
  if (!wanted) return [];
  const exact = files.filter((file) => plain(file.name) === wanted);
  return exact.length > 0 ? exact : files.filter((file) => plain(file.name).includes(wanted));
}

const pathOf = (documentId: string) => `adventures/check/${documentId}`;

/** `review_document`: starts the check of one file on the Adventures page. The chat does not wait
 *  for it. `openId` is the file that page shows. */
export async function reviewFromChat(campaignId: string, args: unknown, files: () => Promise<NamedFile[]>, openId: string | null, show: (place: string) => void): Promise<Result> {
  const { filename, pageFrom, pageTo } = given(args);
  const name = typeof filename === "string" ? filename.trim() : "";
  let listed: NamedFile[];
  try {
    listed = await files();
  } catch {
    return failed("Couldn’t look up your files. Check your connection and ask again.");
  }
  const found = name ? filesNamed(listed, name) : listed.filter((file) => file.id === openId);
  if (found.length === 0) return failed(name ? `No file named ${name} here or in your library.` : "Say which file to check.");
  if (found.length > 1) return failed(`${found.length} files match ${name}: ${found.map((file) => file.name).join(", ")}. Say which one.`);
  const [file] = found;
  if (!file.ready) return failed(`${file.name} is not ready yet. Ask again once it says Indexed.`);
  // The GM may have started typing while the files were looked up.
  if (leavingLosesWork()) return failed("The open page has unsaved changes. Save or discard them, then ask again.");
  const pages: Pages = { from: pageIn(pageFrom), to: pageIn(pageTo) };
  const running = checkOf(campaignId, file.id)?.status === "checking";
  void checkDocument(campaignId, file.id, pages.from || pages.to ? pages : ALL_PAGES);
  show(pathOf(file.id));
  return { text: running ? `${file.name} is already being checked, on the Adventures page.` : `Checking ${file.name} on the Adventures page. It takes a minute or two.`, failed: false };
}

/** `show_finding`: opens one finding of the check on screen. */
export function showFindingFromChat(campaignId: string, args: unknown, openId: string | null, show: (place: string) => void): Result {
  const check = openId ? checkOf(campaignId, openId) : undefined;
  if (check?.status !== "ready") return failed("No finished check is open on the Adventures page.");
  const { kind, number } = given(args);
  const finding = kind === "hole" || kind === "hook" ? findingIn(check.review, `${kind}-${String(number)}`) : null;
  if (!finding) return failed("Quillbert named a finding this check doesn’t have.");
  show(`${pathOf(check.review.documentId)}?finding=${findingKey(finding)}`);
  return { text: `Opened ${kind === "hole" ? "plot hole" : "hook"} ${finding.at + 1}.`, failed: false };
}

const list = (count: number, one: string) => `${count} ${one}${count === 1 ? "" : one === "fix" ? "es" : "s"}`;

/** `pick_fixes`: ticks what to use from the check on screen, and with `then: "make"` makes the adventure.
 *  The lists are everything ticked afterwards, so a call can also untick. `written` finds the
 *  adventure the file was made from. */
export async function pickFixesFromChat(campaignId: string, args: unknown, openId: string | null, written: (sourceId: string) => Promise<Adventure | null>, show: (place: string) => void): Promise<Result> {
  const check = openId ? checkOf(campaignId, openId) : undefined;
  if (!openId || check?.status !== "ready") return failed("No finished check is open on the Adventures page.");
  const { holes, newHooks, then } = given(args);
  const { review } = check;
  const isList = (value: unknown, most: number): value is number[] => Array.isArray(value) && value.every((at) => Number.isInteger(at) && at >= 1 && at <= most);
  if (!isList(holes, review.holes.length) || !isList(newHooks, review.ideas.length)) return failed("Quillbert named a finding this check doesn’t have, so nothing was ticked.");
  const bare = holes.filter((at) => !review.holes[at - 1].idea);
  if (bare.length) return failed(`Plot hole ${bare.join(" and ")} has no idea for a fix, so nothing was ticked. Ask Quillbert for one, and write it in yourself.`);
  if (check.making?.status === "making") return failed("The adventure is being made already. Wait until it is done.");
  let adventure: Adventure | null = null;
  if (then === "make") {
    try {
      adventure = await written(openId);
    } catch {
      return failed("Couldn’t look up your adventures. Check your connection and ask again.");
    }
    if (isDirty(deskOf(campaignId, adventure?.id ?? NEW))) return failed(adventure ? "Save or discard your changes to this adventure first." : "Save or discard the new adventure you’re writing first.");
    if (adventure && !holes.length && !newHooks.length) return failed("Say which fixes to work in.");
    if (!adventure && !review.scenes.length) return failed("This check found no scenes, so there is no adventure to make.");
  }
  pick(campaignId, openId, { holes: holes.map((at) => at - 1), ideas: newHooks.map((at) => at - 1) });
  show(pathOf(openId));
  const ticked = [holes.length && list(holes.length, "fix"), newHooks.length && list(newHooks.length, "new hook")].filter(Boolean).join(" and ") || "nothing";
  if (then !== "make") return { text: `Ticked ${ticked}.`, failed: false };
  void makeAdventure(campaignId, openId, adventure);
  return { text: `Ticked ${ticked}. ${adventure ? "Working them in" : "Making it an adventure"} on the Adventures page. It takes a minute or two, and nothing is saved.`, failed: false };
}
