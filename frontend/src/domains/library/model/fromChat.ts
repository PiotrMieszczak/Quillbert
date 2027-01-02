import { leavingLosesWork } from "../../../lib/screenView";
import { fetchDocuments } from "../api/documents";
import { fetchNote } from "../api/notes";
import { isNamed, type NoteSource } from "./note";
import { fillNote, parseNoteChanges, withChanges } from "./noteEdit";

/** `place`: where to show it. */
type Result = { text: string; failed: boolean; place?: string };
const failed = (text: string): Result => ({ text, failed: true });

/** `edit_note`: fills changes into a saved note, unsaved, on its page. With no name it means the
 *  note on screen, `openId`. */
export async function editNoteFromChat(campaignId: string, args: unknown, sources: NoteSource[], openId: string | null): Promise<Result> {
  const changes = parseNoteChanges(args, sources);
  if ("error" in changes) return failed(`Quillbert’s changes couldn’t open: ${changes.error}`);
  try {
    const notes = (await fetchDocuments({ campaignId })).filter(({ isNote }) => isNote);
    const meant = notes.filter((note) => (changes.note ? isNamed(note, changes.note) : note.id === openId));
    if (meant.length === 0) return failed(changes.note ? `No note named ${changes.note} in this campaign.` : "No note is open. Say which one to change.");
    // Of two notes with one title, the open one is meant.
    const one = meant.length === 1 ? meant[0] : meant.find(({ id }) => id === openId);
    if (!one) return failed(`${meant.length} notes are named ${changes.note}, so nothing changed. Open the one you mean, then ask again.`);
    const changed = withChanges(await fetchNote(campaignId, one.id), changes);
    if ("error" in changed) return failed(`Nothing changed in ${one.name}. ${changed.error}`);
    // The GM may have started writing while the note loaded.
    if (leavingLosesWork()) return failed("You started writing on the page, so nothing changed.");
    fillNote(one.id, changed);
    return { text: `Changed ${one.name} on its page. Not saved yet.`, failed: false, place: `documents/${one.id}` };
  } catch {
    return failed("Couldn’t load your notes, so nothing changed. Check your connection and ask again.");
  }
}
