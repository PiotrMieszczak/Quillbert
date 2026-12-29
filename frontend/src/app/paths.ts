import { NAV_ITEMS } from "./shell/navItems";

/** The address of a view in a campaign, with what is open on it ("adventures/check/4"), or of a page outside it: "library", "settings/profile". */
export const pathOf = (campaignId: string, place: string) =>
  NAV_ITEMS.some((item) => item.id === place.split("/")[0]) ? `/c/${encodeURIComponent(campaignId)}/${place}` : `/${place}`;

/** The campaign an address is in, or null. */
export const campaignIn = (pathname: string) => /^\/c\/([^/]+)/.exec(pathname)?.[1] ?? null;
