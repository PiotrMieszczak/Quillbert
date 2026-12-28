import { apiFetch } from "../../../lib/api";
import { errorMessage } from "../model/errorMessage";
import { endSummary, startSummary } from "../model/store";
import type { SummaryPart } from "../model/summary";
import { sessionPath } from "./sessions";

/** The backend's drafted summary (docs/api-contract.md → Sessions). Stays inside api/ (ADR-0015). */
type SummaryDraftDto = { parts: { text: string; sources: { number: number; text: string }[] }[] };

const toParts = (dto: SummaryDraftDto): SummaryPart[] =>
  dto.parts.map(({ text, sources }) => ({ text, sources: sources.map((line) => ({ number: line.number, text: line.text })) }));

/** Has Quillbert read a session's whole saved log and draft its summary (ADR-0042). The draft
 *  waits in the store, so it survives a look at another page; the server keeps nothing. */
export async function draftSummary(campaignId: string, id: string) {
  const run = startSummary(campaignId, id);
  if (!run) return;
  try {
    const { data } = await apiFetch<SummaryDraftDto>(`${sessionPath(campaignId, id)}/summary-draft`, { method: "POST" });
    endSummary(campaignId, id, run, { status: "ready", parts: toParts(data) });
  } catch (error) {
    endSummary(campaignId, id, run, { status: "failed", error: errorMessage(error) });
  }
}
