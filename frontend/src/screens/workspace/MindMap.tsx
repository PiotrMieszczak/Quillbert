import { MindMap as Map } from "../../domains/relationships";
import type { PageProps } from "./page";

export function MindMap({ campaign }: PageProps) {
  return <Map key={campaign.id} campaignId={campaign.id} />;
}
