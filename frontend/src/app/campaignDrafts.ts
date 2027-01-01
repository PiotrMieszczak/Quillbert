import type { createBrowserRouter } from "react-router";
import { clearAdventureDrafts } from "../domains/adventure";
import { clearDraft } from "../domains/cast";
import { clearNotes } from "../domains/library";
import { clearMapInbox } from "../domains/maps";
import { clearQuestDrafts } from "../domains/quests";
import { clearRegionDrafts } from "../domains/regions";
import { clearConnectionDrafts } from "../domains/relationships";
import { campaignIn } from "./paths";

/** Drops the drafts and open records waiting for one campaign's pages. Session writing and
 *  Crucible keep theirs apart by campaign. */
export function clearCampaignDrafts() {
  clearDraft();
  clearQuestDrafts();
  clearAdventureDrafts();
  clearRegionDrafts();
  clearConnectionDrafts();
  clearMapInbox();
  clearNotes();
}

/** A draft belongs to the campaign it was made in, so opening another one clears them. This
 *  listens to the router, not a component: it must run before the new campaign's pages read them. */
export function clearDraftsBetweenCampaigns(router: Pick<ReturnType<typeof createBrowserRouter>, "state" | "subscribe">) {
  let last = campaignIn(router.state.location.pathname);
  return router.subscribe(({ location }) => {
    const next = campaignIn(location.pathname);
    if (next === null || next === last) return;
    if (last !== null) clearCampaignDrafts();
    last = next;
  });
}
