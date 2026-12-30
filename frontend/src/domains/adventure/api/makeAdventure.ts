import { ApiError, apiFetch } from "../../../lib/api";
import type { Rewrite } from "../model/rewrite";
import { endMaking, startMaking, type Making } from "../model/store";
import type { Adventure } from "../model/written";

let made = 0;

/** Has Quillbert read the checked file again and set it down as an adventure with the ticked fixes
 *  worked in, or only work the fixes into `written` (docs/api-contract.md → Making it an
 *  adventure). The outcome waits in the store; nothing is saved. */
export async function makeAdventure(campaignId: string, documentId: string, written: Adventure | null) {
  const started = startMaking(campaignId, documentId);
  if (!started) return;
  const { run, check } = started;
  const { review, pages, picked } = check;
  const end = (outcome: Exclude<Making, { status: "making" }>) => endMaking(campaignId, documentId, run, outcome);
  const done = (rewrite: Rewrite) => end({ status: "made", rewrite, used: picked, base: written, origin: `check/${documentId}/${++made}` });
  // Only new hooks were ticked: they go in as they are.
  if (written && picked.holes.length === 0) return done({ outline: null, changes: [] });
  try {
    const { data } = await apiFetch<Rewrite | { error: string } | null>(`/campaigns/${encodeURIComponent(campaignId)}/documents/${encodeURIComponent(documentId)}/adventure`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        pageFrom: pages.from,
        pageTo: pages.to,
        scenes: written ? [] : review.scenes.map(({ title, start }) => ({ title, start })),
        fixes: picked.holes.map((at) => ({ problem: review.holes[at].problem, idea: review.holes[at].idea })),
      }),
    });
    // As in checkDocument: a failure comes inside a 200, a dropped connection leaves no JSON.
    if (!data) end({ status: "failed", error: "The connection dropped before it was done. Try again." });
    else if ("error" in data) end({ status: "failed", error: data.error });
    else done(data);
  } catch (error) {
    end({ status: "failed", error: error instanceof ApiError ? error.message : "Check your connection and try again." });
  }
}
