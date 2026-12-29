import { useEffect } from "react";
import { useBlocker } from "react-router";
import { isUnsaved, useCrucible } from "../domains/crucible";
import { anyUnsaved } from "../domains/sessions";
import { leavingLosesWork } from "../lib/screenView";

const QUESTION = "Leave without saving your changes?";

/** True when nothing would be lost, or the GM says to go on. */
export const confirmLeave = () => !leavingLosesWork() || window.confirm(QUESTION);

let asked = false;

/** Goes to another address after `confirmLeave`, without asking a second time. */
export function withoutAsking(go: () => void) {
  asked = true;
  try {
    go();
  } finally {
    asked = false;
  }
}

/** The one guard for unsaved writing: a link, Back, a tool and a reload all pass it (ADR-0052). */
export function useLeaveGuard() {
  const blocker = useBlocker(({ currentLocation, nextLocation }) => !asked && currentLocation.pathname !== nextLocation.pathname && leavingLosesWork());
  useEffect(() => {
    if (blocker.state !== "blocked") return;
    if (window.confirm(QUESTION)) blocker.proceed();
    else blocker.reset();
  }, [blocker]);

  useEffect(() => {
    // Sessions and Crucible keep their writing between pages, but not past the tab.
    const onUnload = (event: BeforeUnloadEvent) => {
      if (leavingLosesWork() || anyUnsaved() || isUnsaved(useCrucible.getState())) event.preventDefault();
    };
    window.addEventListener("beforeunload", onUnload);
    return () => window.removeEventListener("beforeunload", onUnload);
  }, []);
}
