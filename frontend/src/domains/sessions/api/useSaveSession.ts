import { useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { campaignsKey } from "../../campaign";
import { documentsKey } from "../../library";
import { deskOf, dropSummary, forgetSession, markSaved } from "../model/store";
import { deleteSession, saveSession, saveSummary, sessionsKey } from "./sessions";
import type { SessionDraft } from "../model/types";

/** Everything a saved or deleted session changes on screen: the list, the campaign's session
 *  count, and the document its log is cited from (ADR-0034). */
function useRefresh(campaignId: string) {
  const queryClient = useQueryClient();
  return useCallback(async () => {
    void queryClient.invalidateQueries({ queryKey: campaignsKey });
    void queryClient.invalidateQueries({ queryKey: documentsKey({ campaignId }) });
    await queryClient.invalidateQueries({ queryKey: sessionsKey(campaignId) });
  }, [queryClient, campaignId]);
}

/** Saves what the Sessions page has open. The page's Save and a chat card's Save changes both
 *  come here, so there is one way in, and it is a click (BND-007). */
export function useSaveSession(campaignId: string) {
  const refresh = useRefresh(campaignId);
  /** `asNew` creates it again, when the open session was deleted elsewhere. */
  return async (asNew = false) => {
    const { creating, openId, draft } = deskOf(campaignId);
    if (!draft) return;
    const saved = await saveSession(campaignId, creating || asNew ? null : openId, draft);
    // The list first, so the page never shows the old text between the two.
    await refresh();
    markSaved(campaignId, draft, saved);
  };
}

/** Creates a chat draft as it stands, at the GM's click. */
export function useCreateSession(campaignId: string) {
  const refresh = useRefresh(campaignId);
  return async (draft: SessionDraft) => {
    const saved = await saveSession(campaignId, null, draft);
    await refresh();
    return saved;
  };
}

/** Saves a drafted summary, at the GM's click. */
export function useSaveSummary(campaignId: string) {
  const refresh = useRefresh(campaignId);
  return async (id: string, summary: string) => {
    await saveSummary(campaignId, id, summary);
    await refresh();
    dropSummary(campaignId, id);
  };
}

export function useDeleteSession(campaignId: string) {
  const refresh = useRefresh(campaignId);
  return async (id: string) => {
    await deleteSession(campaignId, id);
    forgetSession(campaignId);
    dropSummary(campaignId, id);
    await refresh();
  };
}
