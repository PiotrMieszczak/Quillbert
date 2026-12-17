import { type Campaign, useSystems } from "../domains/campaign";
import { DraftCard, useReplyDrafts } from "../domains/cast";

type DraftReplyProps = {
  campaign: Campaign;
  messageId: string;
  onShowList: (isPlayer: boolean) => void;
  onOpen: (id: string, isPlayer: boolean) => void;
};

/** What a reply drafted, under the reply: a card per character, a draft or, once created, the
 *  character (ADR-0037). */
export function DraftReply({ campaign, messageId, ...rest }: DraftReplyProps) {
  // The campaign names its system; the sheet is keyed by the system's id.
  const systemId = useSystems().data?.find((system) => system.name === campaign.system)?.id;
  const origins = useReplyDrafts(messageId);
  return origins.map((origin) => <DraftCard key={origin} campaignId={campaign.id} systemId={systemId} origin={origin} {...rest} />);
}
