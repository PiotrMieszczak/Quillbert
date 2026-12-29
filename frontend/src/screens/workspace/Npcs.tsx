import { useState } from "react";
import { NpcTalks, TalkButton } from "../../domains/assistant";
import { type Campaign, useSystems } from "../../domains/campaign";
import {
  CardGrid,
  CharacterCard,
  CharacterPage,
  RelationshipFilter,
  useCharacters,
  useDraftInbox,
  useOpenRecord,
  type Relationship,
} from "../../domains/cast";
import { Connections } from "../../domains/relationships";
import { useScreenView } from "../../lib/screenView";
import { PageTitle } from "../../ui/components";
import styles from "./Cast.module.css";

export function Npcs({ campaign, onNavigate }: { campaign: Campaign; onNavigate: (view: string) => void }) {
  const [relationship, setRelationship] = useState<Relationship | null>(null);
  // The character shown in place of the list: a draft or a character from the chat, else the
  // one the GM picked; id null is a new one.
  const { open, pick, close, created } = useOpenRecord(campaign.id, false);
  const npcs = useCharacters(campaign.id, { isPlayer: false, relationship });
  // The campaign carries its system's name, not the id the sheet is keyed by.
  const systemId = useSystems().data?.find((system) => system.name === campaign.system)?.id;
  const unsaved = useDraftInbox((state) => state.unsaved);
  useScreenView({ page: "npcs", recordId: open?.id, creating: open !== null && open.id === null, unsaved, filter: relationship });
  if (open)
    return (
      <CharacterPage
        key={open.key}
        assistantDraft={open.drafted}
        showPortrait={open.portrait}
        keepNote={open.keep}
        talk={{
          button: (who) => <TalkButton who={{ campaignId: campaign.id, characterId: Number(who.id), name: who.name, portrait: who.portrait }} />,
          tab: (who) => <NpcTalks who={{ campaignId: campaign.id, characterId: Number(who.id), name: who.name, portrait: who.portrait }} />,
        }}
        campaignId={campaign.id}
        connections={open.id && <Connections campaignId={campaign.id} type="character" id={open.id} onNavigate={onNavigate} />}
        systemId={systemId}
        systemName={campaign.system}
        characterId={open.id}
        isPlayer={false}
        listLabel="NPCs"
        onClose={close}
        onCreated={created}
      />
    );
  return (
    <div className={styles.view}>
      <header className={styles.header}>
        <div className={styles.heading}>
          <PageTitle>NPCs</PageTitle>
          <p className={styles.sub}>The cast the party has met, by how they stand toward it.</p>
        </div>
        <button type="button" className={styles.add} onClick={() => pick(null)}>
          Add NPC
        </button>
      </header>
      <RelationshipFilter value={relationship} onChange={setRelationship} />
      <CardGrid query={npcs} empty={relationship ? "No NPCs with this relationship yet." : "No NPCs in this campaign yet."}>
        {(character) => <CharacterCard character={character} onOpen={() => pick(character.id)} />}
      </CardGrid>
    </div>
  );
}
