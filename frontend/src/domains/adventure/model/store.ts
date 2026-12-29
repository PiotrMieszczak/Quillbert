import { create } from "zustand";
import type { Pages, Review } from "./types";

/** One file's check. It lives here, not on the page, so it survives a look at another page; the
 *  server keeps nothing (ADR-0053). */
export type Check =
  | { status: "checking"; run: symbol; pages: Pages }
  | { status: "ready"; review: Review; pages: Pages }
  | { status: "failed"; error: string; pages: Pages };

type CheckStore = {
  /** Keyed "campaign/document": the party's names went into it. */
  checks: Record<string, Check>;
  /** The one the Adventures page shows. */
  shown: string | null;
};

export const useCheckStore = create<CheckStore>(() => ({ checks: {}, shown: null }));
const { getState: get, setState: set } = useCheckStore;

const keyOf = (campaignId: string, documentId: string) => `${campaignId}/${documentId}`;

export const checkOf = (campaignId: string, documentId: string): Check | undefined => get().checks[keyOf(campaignId, documentId)];
export const useCheck = (campaignId: string, documentId: string): Check | undefined => useCheckStore((state) => state.checks[keyOf(campaignId, documentId)]);

/** Starts a check, or returns null while one of this file is still running. */
export function startCheck(campaignId: string, documentId: string, pages: Pages): symbol | null {
  if (checkOf(campaignId, documentId)?.status === "checking") return null;
  const run = Symbol();
  set((state) => ({ checks: { ...state.checks, [keyOf(campaignId, documentId)]: { status: "checking", run, pages } } }));
  return run;
}

/** Puts the outcome in place, unless the check was dropped meanwhile. */
export function endCheck(campaignId: string, documentId: string, run: symbol, outcome: { review: Review } | { error: string }) {
  const check = checkOf(campaignId, documentId);
  if (check?.status !== "checking" || check.run !== run) return;
  const { pages } = check;
  const next: Check = "review" in outcome ? { status: "ready", review: outcome.review, pages } : { status: "failed", error: outcome.error, pages };
  set((state) => ({ checks: { ...state.checks, [keyOf(campaignId, documentId)]: next } }));
}

/** Which check the page shows, for `reviewView`; null when it closes. */
export const showing = (campaignId: string | null, documentId?: string) => set({ shown: campaignId && documentId ? keyOf(campaignId, documentId) : null });

export const shownCheck = () => {
  const { checks, shown } = get();
  return shown === null ? undefined : checks[shown];
};

export const resetChecks = () => set({ checks: {}, shown: null });
