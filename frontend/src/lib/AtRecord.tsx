import type { ReactNode } from "react";
import { useParams } from "react-router";

/** For tests, see inCampaign.tsx: a page that is given the record in its address. */
export function AtRecord({ page }: { page: (record: string | null) => ReactNode }) {
  return page(useParams().record ?? null);
}
