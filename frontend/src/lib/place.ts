import { useCallback, useEffect, useRef } from "react";
import { useNavigate, useParams } from "react-router";
import { leavingLosesWork } from "./screenView";

/** A place in the open campaign, as its address reads after the campaign: "npcs", "npcs/12",
 *  "quests/new", "maps/3?marker=7" (ADR-0052). */
export const placePath = (campaignId: string, place: string) => `/c/${encodeURIComponent(campaignId)}/${place}`;

export const LEAVE_QUESTION = "Leave without saving your changes?";

/** True when nothing would be lost, or the GM says to go on. */
export const confirmLeave = () => !leavingLosesWork() || window.confirm(LEAVE_QUESTION);

let asked = false;
export const alreadyAsked = () => asked;

/** Goes to another address without the guard asking: it was asked, or the writing is saved. */
export function withoutAsking(go: () => void) {
  asked = true;
  try {
    go();
  } finally {
    asked = false;
  }
}

export type GoTo = (place: string, how?: { replace?: boolean; saved?: boolean }) => void;

/** Goes to a place in the open campaign. `saved`: nothing is left to lose here, so do not ask. */
export function useGoTo(): GoTo {
  const { campaignId = "" } = useParams();
  const navigate = useNavigate();
  return useCallback(
    (place, { replace = false, saved = false } = {}) => {
      const path = placePath(campaignId, place);
      // Showing what is already open is no step to go back from.
      const same = path === window.location.pathname + window.location.search;
      const go = () => void navigate(path, { replace: replace || same });
      if (saved) withoutAsking(go);
      else go();
    },
    [campaignId, navigate],
  );
}

/** For a page whose store outlives it (Sessions, Crucible, the mind map): keeps the address and
 *  the store on the same record. A new address is offered to `arrive`, which returns false while
 *  it cannot tell yet. Any other difference means the store moved, by Quillbert, a save or a
 *  refusal to drop writing, and the address follows it. */
export function useStorePlace({ here, arrive, now, replace }: { here: string; arrive: () => boolean; now: () => string; replace: (from: string, to: string) => boolean }) {
  const goTo = useGoTo();
  const arrived = useRef<string | null>(null);
  const going = useRef<string | null>(null);
  useEffect(() => {
    if (arrived.current !== here) {
      going.current = null;
      if (!arrive()) return;
      arrived.current = here;
    }
    const at = now();
    if (at === here) going.current = null;
    else if (at !== going.current) {
      going.current = at;
      goTo(at, { replace: replace(here, at), saved: true });
    }
  });
}
