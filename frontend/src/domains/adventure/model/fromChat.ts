import { leavingLosesWork } from "../../../lib/screenView";
import { checkDocument } from "../api/checkDocument";
import { checkOf } from "./store";
import { ALL_PAGES, findingIn, findingKey, type Pages } from "./types";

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
