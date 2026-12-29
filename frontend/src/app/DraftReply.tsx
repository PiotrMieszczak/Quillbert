import { type Campaign, useSystems } from "../domains/campaign";
import { DraftCard, useCharacters, useReplyDrafts } from "../domains/cast";
import { QuestDraftCard, useReplyQuestDrafts } from "../domains/quests";
import { RegionDraftCard, useReplyRegionDrafts } from "../domains/regions";
import { ConnectionDraftCard, useReplyConnections } from "../domains/relationships";
import { SessionCard, sessionPlace, useReplySessions } from "../domains/sessions";

type DraftReplyProps = {
  campaign: Campaign;
  messageId: string;
  /** Goes to a place in the campaign, e.g. the form a draft opens in. */
  onShow: (place: string) => void;
  /** The GM follows a link out of the chat. */
  onLeave: () => void;
};

/** What a reply drafted, under the reply: a card per character, quest, place, connection
 *  and session,
 *  a draft or, once created, the saved record (ADR-0037). */
export function DraftReply({ campaign, messageId, onShow, onLeave }: DraftReplyProps) {
  // The campaign names its system; the sheet is keyed by the system's id.
  const systemId = useSystems().data?.find((system) => system.name === campaign.system)?.id;
  const origins = useReplyDrafts(messageId);
  const questOrigins = useReplyQuestDrafts(messageId);
  const regionOrigins = useReplyRegionDrafts(messageId);
  const connectionOrigins = useReplyConnections(messageId);
  const sessionOrigins = useReplySessions(messageId);
  return (
    <>
      {origins.map((origin) => (
        <DraftCard key={origin} campaignId={campaign.id} systemId={systemId} origin={origin} onShowForm={(isPlayer) => onShow(isPlayer ? "players/new" : "npcs/new")} onLeave={onLeave} />
      ))}
      {questOrigins.length > 0 && <QuestDrafts campaignId={campaign.id} origins={questOrigins} onShowForm={() => onShow("quests/new")} onLeave={onLeave} />}
      {regionOrigins.map((origin) => (
        <RegionDraftCard key={origin} campaignId={campaign.id} origin={origin} onShowForm={() => onShow("regions/new")} onLeave={onLeave} />
      ))}
      {connectionOrigins.map((origin) => (
        <ConnectionDraftCard key={origin} campaignId={campaign.id} origin={origin} onLeave={onLeave} />
      ))}
      {sessionOrigins.map((origin) => (
        <SessionCard key={origin} campaignId={campaign.id} origin={origin} onShow={() => onShow(sessionPlace(campaign.id))} onLeave={onLeave} />
      ))}
    </>
  );
}

/** Quest cards, with the cast a drafted giver is matched to; loaded only when a reply drafted one. */
function QuestDrafts({ campaignId, origins, ...rest }: { campaignId: string; origins: string[]; onShowForm: () => void; onLeave: () => void }) {
  const npcs = useCharacters(campaignId, { isPlayer: false }).data ?? [];
  const party = useCharacters(campaignId, { isPlayer: true }).data ?? [];
  const people = [...party, ...npcs].map(({ id, name }) => ({ id, name }));
  return origins.map((origin) => <QuestDraftCard key={origin} campaignId={campaignId} origin={origin} people={people} {...rest} />);
}
