import { useEffect } from "react";
import { useBlocker, type Location } from "react-router";
import { isUnsaved, useCrucible } from "../domains/crucible";
import { anyUnsavedAdventure } from "../domains/adventure";
import { anyUnsaved } from "../domains/sessions";
import { alreadyAsked, LEAVE_QUESTION } from "../lib/place";
import { leavingLosesWork } from "../lib/screenView";

/** What an address has open. An NPC's talks are part of the NPC's page. */
const openAt = ({ pathname, search }: Location) => pathname.replace(/\/talks(\/\d+)?$/, "") + search;

/** The one guard for unsaved writing: a link, Back, a tool and a reload all pass it (ADR-0052). */
export function useLeaveGuard() {
  const blocker = useBlocker(({ currentLocation, nextLocation }) => !alreadyAsked() && openAt(currentLocation) !== openAt(nextLocation) && leavingLosesWork());
  useEffect(() => {
    if (blocker.state !== "blocked") return;
    if (window.confirm(LEAVE_QUESTION)) blocker.proceed();
    else blocker.reset();
  }, [blocker]);

  useEffect(() => {
    // Sessions, Adventures and Crucible keep their writing between pages, but not past the tab.
    const onUnload = (event: BeforeUnloadEvent) => {
      if (leavingLosesWork() || anyUnsaved() || anyUnsavedAdventure() || isUnsaved(useCrucible.getState())) event.preventDefault();
    };
    window.addEventListener("beforeunload", onUnload);
    return () => window.removeEventListener("beforeunload", onUnload);
  }, []);
}
