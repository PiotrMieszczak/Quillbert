import { apiFetch } from "../../../lib/api";
import { errorMessage } from "../model/errorMessage";
import { endSummary, startSummary } from "../model/store";
import type { SummaryPart } from "../model/summary";
import { sessionPath } from "./sessions";

/** Has Quillbert read a session's whole saved log and draft its summary (ADR-0042). The draft
 *  waits in the store, so it survives a look at another page; the server keeps nothing. */
export async function draftSummary(campaignId: string, id: string) {
  const run = startSummary(campaignId, id);
  if (!run) return;
  try {
    const { data } = await apiFetch<{ parts: SummaryPart[] }>(`${sessionPath(campaignId, id)}/summary-draft`, { method: "POST" });
    endSummary(campaignId, id, run, { status: "ready", parts: data.parts });
  } catch (error) {
    endSummary(campaignId, id, run, { status: "failed", error: errorMessage(error) });
  }
}
