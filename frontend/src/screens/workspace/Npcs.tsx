import { useState } from "react";
import { type Campaign, useSystems } from "../../domains/campaign";
import {
  CardGrid,
  CharacterCard,
  CharacterPage,
  RelationshipFilter,
  useCharacters,
  useDraftInbox,
  type Relationship,
} from "../../domains/cast";
import { PageTitle } from "../../ui/components";
import styles from "./Cast.module.css";

export function Npcs({ campaign }: { campaign: Campaign }) {
  const [relationship, setRelationship] = useState<Relationship | null>(null);
  // The character shown in place of the list; id null is a new one.
  // `key` keeps a created draft's page mounted while it turns into the saved record.
  const [picked, setPicked] = useState<{ id: string | null; key?: number } | null>(null);
  // A draft Quillbert opened shows until it is created or closed (ADR-0037).
  const incoming = useDraftInbox((state) => state.incoming);
  // A draft from another campaign never opens here.
  const drafted = incoming?.campaignId === campaign.id ? incoming : null;
  const clearDraft = useDraftInbox((state) => state.clear);
  const open = drafted ? { id: null, drafted } : picked;
  const close = () => {
    clearDraft();
    setPicked(null);
  };
  const npcs = useCharacters(campaign.id, { isPlayer: false, relationship });
  // The campaign carries its system's name, not the id the sheet is keyed by.
  const systemId = useSystems().data?.find((system) => system.name === campaign.system)?.id;
  if (open)
    return (
      <CharacterPage
        key={"drafted" in open ? open.drafted.at : (open.key ?? open.id ?? "new")}
        assistantDraft={"drafted" in open ? open.drafted : undefined}
        campaignId={campaign.id}
        systemId={systemId}
        systemName={campaign.system}
        characterId={open.id}
        isPlayer={false}
        listLabel="NPCs"
        onClose={close}
        onCreated={(id) => {
          // Created: the draft is spent, so it can never reopen and be saved twice.
          if (!drafted) return;
          clearDraft();
          setPicked({ id, key: drafted.at });
        }}
      />
    );
  return (
    <div className={styles.view}>
      <header className={styles.header}>
        <div className={styles.heading}>
          <PageTitle>NPCs</PageTitle>
          <p className={styles.sub}>The cast the party has met, by how they stand toward it.</p>
        </div>
        <button type="button" className={styles.add} onClick={() => setPicked({ id: null })}>
          Add NPC
        </button>
      </header>
      <RelationshipFilter value={relationship} onChange={setRelationship} />
      <CardGrid query={npcs} empty={relationship ? "No NPCs with this relationship yet." : "No NPCs in this campaign yet."}>
        {(character) => <CharacterCard character={character} onOpen={() => setPicked({ id: character.id })} />}
      </CardGrid>
    </div>
  );
}
