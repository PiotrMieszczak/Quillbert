import { deskOf, draftOf, fill, isDirty, NEW, openDesk } from "./desk";
import { adventureFromFile, withChanges, withHooks } from "./rewrite";
import { checkOf } from "./store";
import { emptyAdventure, isSavedId, type Adventure } from "./written";

type Records = Parameters<typeof adventureFromFile>[3];

/** Opens what Quillbert made of a check in the adventure's form, unsaved: a new adventure, or the
 *  written one with its changes. Gives the place to go to, or why it cannot open. */
export function openMade(campaignId: string, documentId: string, current: Adventure | null, records: Records): { place: string } | { error: string } {
  const check = checkOf(campaignId, documentId);
  if (check?.status !== "ready" || check.making?.status !== "made") return { error: "There is nothing to open. Try again." };
  const { rewrite, used, base, origin } = check.making;
  const hooks = used.ideas.map((at) => check.review.ideas[at]);
  const id = current?.id ?? NEW;
  const desk = deskOf(campaignId, id);
  // Opened before: the GM may have written on, so it stays as it is.
  if (desk?.origin === origin) return { place: `adventures/${id}` };
  if (isDirty(desk)) return { error: current ? "Save or discard your changes to this adventure first." : "Save or discard the new adventure you’re writing first." };
  if (rewrite.outline) {
    const filled = adventureFromFile(check.review, { ...rewrite, outline: rewrite.outline }, hooks, records);
    openDesk(campaignId, NEW, emptyAdventure(), { ...filled, origin });
    return { place: "adventures/new" };
  }
  // The changes were made for the text as it was then.
  if (!current || JSON.stringify(current) !== JSON.stringify(base)) return { error: "The adventure has changed since. Check it again." };
  const filled = withHooks(withChanges(draftOf(current), rewrite.changes), hooks);
  const saved = filled.scene !== null && isSavedId(filled.scene);
  openDesk(campaignId, id, draftOf(current), { origin });
  fill(campaignId, id, draftOf(current), { ...filled, scene: saved ? null : filled.scene });
  return { place: `adventures/${id}${saved ? `?scene=${filled.scene}` : ""}` };
}
