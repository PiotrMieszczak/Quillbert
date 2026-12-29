import { placePath } from "../lib/place";
import { NAV_ITEMS } from "./shell/navItems";

/** The address of a place in a campaign ("npcs", "npcs/12"), or of a page outside it: "library",
 *  "settings/profile". */
export const pathOf = (campaignId: string, place: string) =>
  NAV_ITEMS.some((item) => item.id === /^[^/?]*/.exec(place)![0]) ? placePath(campaignId, place) : `/${place}`;

/** The campaign an address is in, or null. */
export const campaignIn = (pathname: string) => /^\/c\/([^/]+)/.exec(pathname)?.[1] ?? null;
