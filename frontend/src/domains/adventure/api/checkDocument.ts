import { ApiError, apiFetch } from "../../../lib/api";
import { endCheck, startCheck } from "../model/store";
import { ALL_PAGES, type Pages, type Review } from "../model/types";

/** The backend's review (docs/api-contract.md → Checking an adventure). Stays inside api/ (ADR-0015). */
type ReviewDto = Omit<Review, "documentId" | "unreadable"> & { documentId: number; meta: string | null };

const toReview = ({ documentId, meta, ...rest }: ReviewDto): Review => ({
  ...rest,
  documentId: String(documentId),
  unreadable: Number(/(\d+) unreadable/.exec(meta ?? "")?.[1] ?? 0),
});

/** Has Quillbert read a whole file and look for plot hooks and plot holes. It takes a minute or
 *  more; the outcome waits in the store. */
export async function checkDocument(campaignId: string, documentId: string, pages: Pages = ALL_PAGES) {
  const run = startCheck(campaignId, documentId, pages);
  if (!run) return;
  try {
    const { data } = await apiFetch<ReviewDto | { error: string } | null>(`/campaigns/${encodeURIComponent(campaignId)}/documents/${encodeURIComponent(documentId)}/review`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pageFrom: pages.from, pageTo: pages.to }),
    });
    // The answer has begun before the model is done, so its failure comes inside a 200, and a
    // dropped connection leaves no JSON at all.
    if (!data) endCheck(campaignId, documentId, run, { error: "The connection dropped before the check was done. Try again." });
    else endCheck(campaignId, documentId, run, "error" in data ? { error: data.error } : { review: toReview(data) });
  } catch (error) {
    endCheck(campaignId, documentId, run, { error: error instanceof ApiError ? error.message : "Check your connection and try again." });
  }
}
