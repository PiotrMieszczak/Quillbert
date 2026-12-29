import { AdventureDraftCard, useReplyAdventures } from "../domains/adventure";
import { type Campaign, useSystems } from "../domains/campaign";
import { DraftCard, useCharacters, useFactions, useReplyDrafts } from "../domains/cast";
import { QuestDraftCard, useReplyQuestDrafts } from "../domains/quests";
import { RegionDraftCard, useRegions, useReplyRegionDrafts } from "../domains/regions";
import { ConnectionDraftCard, useReplyConnections } from "../domains/relationships";
import { SessionCard, sessionPlace, useReplySessions } from "../domains/sessions";

type DraftReplyProps = {
  campaign: Campaign;
  messageId: string;
  /** Goes to a place in the campaign, e.g. the form a draft opens in. */
  onShow: (place: string) => void;
  /** The GM follows a link out of the chat. */
  onLeave: () => void;
  /** Sends a message to Quillbert as the GM; absent while a reply is running. */
  onAsk?: (content: string) => void;
};

/** What a reply drafted, under the reply: a card per character, quest, place, connection,
 *  session and adventure, a draft or, once created, the saved record (ADR-0037). */
export function DraftReply({ campaign, messageId, onShow, onLeave, onAsk }: DraftReplyProps) {
  // The campaign names its system; the sheet is keyed by the system's id.
  const systemId = useSystems().data?.find((system) => system.name === campaign.system)?.id;
  const origins = useReplyDrafts(messageId);
  const questOrigins = useReplyQuestDrafts(messageId);
  const regionOrigins = useReplyRegionDrafts(messageId);
  const connectionOrigins = useReplyConnections(messageId);
  const sessionOrigins = useReplySessions(messageId);
  const adventureOrigins = useReplyAdventures(messageId);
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
      {adventureOrigins.length > 0 && <AdventureDrafts campaignId={campaign.id} origins={adventureOrigins} onShowForm={() => onShow("adventures/new")} onLeave={onLeave} onAsk={onAsk} />}
    </>
  );
}

/** Adventure cards, with the records a draft's names are matched to. */
function AdventureDrafts({ campaignId, origins, ...rest }: { campaignId: string; origins: string[]; onShowForm: () => void; onLeave: () => void; onAsk?: (content: string) => void }) {
  const npcs = useCharacters(campaignId, { isPlayer: false });
  const party = useCharacters(campaignId, { isPlayer: true });
  const factions = useFactions(campaignId);
  const regions = useRegions(campaignId);
  const failed = [npcs, party, factions, regions].some((list) => list.isError && !list.data);
  // Until every list has loaded, a name that is there would read as missing.
  const records = npcs.data && party.data && factions.data && regions.data ? { characters: [...party.data, ...npcs.data], factions: factions.data, regions: regions.data } : failed ? "failed" : "loading";
  return origins.map((origin) => <AdventureDraftCard key={origin} campaignId={campaignId} origin={origin} records={records} {...rest} />);
}

/** Quest cards, with the cast a drafted giver is matched to; loaded only when a reply drafted one. */
function QuestDrafts({ campaignId, origins, ...rest }: { campaignId: string; origins: string[]; onShowForm: () => void; onLeave: () => void }) {
  const npcs = useCharacters(campaignId, { isPlayer: false }).data ?? [];
  const party = useCharacters(campaignId, { isPlayer: true }).data ?? [];
  const people = [...party, ...npcs].map(({ id, name }) => ({ id, name }));
  return origins.map((origin) => <QuestDraftCard key={origin} campaignId={campaignId} origin={origin} people={people} {...rest} />);
}
