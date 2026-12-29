import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import { anyUnsavedAdventure, resetChecks, resetDesks } from "../domains/adventure";
import { signOut } from "../domains/auth";
import { resetCrucible } from "../domains/crucible";
import { anyUnsaved, resetSessions } from "../domains/sessions";
import { clearCampaignDrafts } from "./campaignDrafts";
import { confirmLeave, withoutAsking } from "../lib/place";

/** Signs the GM out and leaves nothing of theirs behind for the next one. */
export function useSignOut() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  return () => {
    const kept = anyUnsaved() ? "session" : anyUnsavedAdventure() ? "adventure" : null;
    if (kept ? !window.confirm(`Sign out without saving your ${kept} writing?`) : !confirmLeave()) return;
    clearCampaignDrafts();
    resetSessions();
    resetCrucible();
    resetChecks();
    resetDesks();
    withoutAsking(() => void navigate("/campaigns"));
    // Some query keys (the GM's library) carry no user id; the next GM must not see them.
    queryClient.clear();
    // The next GM starts at the front door, not on this one's page.
    void signOut().then(() => navigate("/login", { replace: true }));
  };
}
