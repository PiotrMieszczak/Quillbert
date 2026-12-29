import type { ComponentProps } from "react";
import { Link, useParams } from "react-router";
import { placePath } from "./place";

/** A link to a place in the open campaign, e.g. `to="npcs/12"`. */
export function PlaceLink({ to, ...rest }: Omit<ComponentProps<typeof Link>, "to"> & { to: string }) {
  const { campaignId = "" } = useParams();
  return <Link data-place to={placePath(campaignId, to)} {...rest} />;
}
