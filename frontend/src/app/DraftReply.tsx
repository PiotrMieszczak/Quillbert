import { type Campaign, useSystems } from "../domains/campaign";
import { DraftCard } from "../domains/cast";

type DraftReplyProps = {
  campaign: Campaign;
  messageId: string;
  onShowList: (isPlayer: boolean) => void;
  onOpen: (id: string, isPlayer: boolean) => void;
};

/** What a reply drafted, under the reply: the draft card, or the character once created. */
export function DraftReply({ campaign, ...rest }: DraftReplyProps) {
  // The campaign names its system; the sheet is keyed by the system's id.
  const systemId = useSystems().data?.find((system) => system.name === campaign.system)?.id;
  return <DraftCard campaignId={campaign.id} systemId={systemId} {...rest} />;
}
