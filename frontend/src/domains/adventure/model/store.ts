import { create } from "zustand";
import type { Rewrite } from "./rewrite";
import { NONE_PICKED, type Pages, type Picked, type Review } from "./types";
import type { Adventure } from "./written";

/** Making the checked file an adventure, or working the fixes into a written one (ADR-0057). */
export type Making =
  | { status: "making"; run: symbol }
  | { status: "failed"; error: string }
  /** `used` is what was ticked then; `base` the written adventure it is for; `origin` names this one
   *  among the drafts, so the page finds what was saved from it. */
  | { status: "made"; rewrite: Rewrite; used: Picked; base: Adventure | null; origin: string };

/** One file's check. It lives here, not on the page, so it survives a look at another page; the
 *  server keeps nothing (ADR-0053). */
export type Check =
  | { status: "checking"; run: symbol; pages: Pages }
  | { status: "ready"; review: Review; pages: Pages; picked: Picked; making: Making | null }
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
  const next: Check = "review" in outcome ? { status: "ready", review: outcome.review, pages, picked: NONE_PICKED, making: null } : { status: "failed", error: outcome.error, pages };
  set((state) => ({ checks: { ...state.checks, [keyOf(campaignId, documentId)]: next } }));
}

type Ready = Extract<Check, { status: "ready" }>;
const change = (campaignId: string, documentId: string, some: Partial<Pick<Ready, "picked" | "making">>) => {
  const check = checkOf(campaignId, documentId);
  if (check?.status === "ready") set((state) => ({ checks: { ...state.checks, [keyOf(campaignId, documentId)]: { ...check, ...some } } }));
};

/** Ticks what to use. A hole without an idea has no fix to use. */
export function pick(campaignId: string, documentId: string, { holes, ideas }: Picked) {
  const check = checkOf(campaignId, documentId);
  if (check?.status !== "ready") return;
  const { review } = check;
  const inOrder = (list: number[], can: (at: number) => boolean) => [...new Set(list)].filter(can).sort((a, b) => a - b);
  change(campaignId, documentId, { picked: { holes: inOrder(holes, (at) => Boolean(review.holes[at]?.idea)), ideas: inOrder(ideas, (at) => at in review.ideas) } });
}

/** Starts making the adventure, or returns null when there is no finished check or one is running. */
export function startMaking(campaignId: string, documentId: string): { run: symbol; check: Ready } | null {
  const check = checkOf(campaignId, documentId);
  if (check?.status !== "ready" || check.making?.status === "making") return null;
  const run = Symbol();
  change(campaignId, documentId, { making: { status: "making", run } });
  return { run, check };
}

/** Puts the outcome in place, unless the file was checked again meanwhile. */
export function endMaking(campaignId: string, documentId: string, run: symbol, making: Exclude<Making, { status: "making" }>) {
  const check = checkOf(campaignId, documentId);
  if (check?.status === "ready" && check.making?.status === "making" && check.making.run === run) change(campaignId, documentId, { making });
}

/** Which check the page shows, for `reviewView`; null when it closes. */
export const showing = (campaignId: string | null, documentId?: string) => set({ shown: campaignId && documentId ? keyOf(campaignId, documentId) : null });

export const shownCheck = () => {
  const { checks, shown } = get();
  return shown === null ? undefined : checks[shown];
};

export const resetChecks = () => set({ checks: {}, shown: null });
