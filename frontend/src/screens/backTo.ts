/** Where a page outside the campaign leads back to. The link that opened it says so. */
export type BackTo = { path: string; label: string };

/** The way back in a location's state, or the campaign list when the address was opened directly. */
export function backTo(state: unknown): BackTo {
  const back = (state as { back?: Partial<BackTo> } | null)?.back;
  if (typeof back?.path === "string" && typeof back.label === "string") return { path: back.path, label: back.label };
  return { path: "/campaigns", label: "Campaigns" };
}
