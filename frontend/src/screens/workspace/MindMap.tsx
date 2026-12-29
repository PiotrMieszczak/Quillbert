import type { Campaign } from "../../domains/campaign";
import { MindMap as Map } from "../../domains/relationships";

export function MindMap({ campaign, onNavigate }: { campaign: Campaign; onNavigate: (view: string) => void }) {
  return <Map key={campaign.id} campaignId={campaign.id} onNavigate={onNavigate} />;
}
