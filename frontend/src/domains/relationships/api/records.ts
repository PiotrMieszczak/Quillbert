import { useCharacters, useFactions } from "../../cast";
import { useQuests } from "../../quests";
import { useRegions } from "../../regions";
import { refKey, type NamedRecord } from "../model/types";

/** Everything in the campaign that a connection may join, by `refKey`, in the order the picker
 *  groups it. Null until all of it has loaded, so a name is never missing for a moment. */
export function useRecords(campaignId: string): Map<string, NamedRecord> | null {
  const npcs = useCharacters(campaignId, { isPlayer: false }).data;
  const party = useCharacters(campaignId, { isPlayer: true }).data;
  const factions = useFactions(campaignId).data;
  const quests = useQuests(campaignId).data;
  const regions = useRegions(campaignId).data;
  if (!npcs || !party || !factions || !quests || !regions) return null;
  const records: NamedRecord[] = [
    ...npcs.map(({ id, name }) => ({ type: "character" as const, id, name, isPlayer: false })),
    ...party.map(({ id, name }) => ({ type: "character" as const, id, name, isPlayer: true })),
    ...factions.map(({ id, name }) => ({ type: "faction" as const, id, name })),
    ...quests.map(({ id, title }) => ({ type: "quest" as const, id, name: title })),
    ...regions.map(({ id, name }) => ({ type: "region" as const, id, name })),
  ];
  return new Map(records.map((record) => [refKey(record), record]));
}
