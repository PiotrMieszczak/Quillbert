import { type Campaign, useSystems } from "../../domains/campaign";
import { CardGrid, CharacterCard, CharacterPage, useCharacters, useDraftInbox, useOpenRecord } from "../../domains/cast";
import { Connections } from "../../domains/relationships";
import { useScreenView } from "../../lib/screenView";
import { PageTitle } from "../../ui/components";
import styles from "./Cast.module.css";

export function Players({ campaign, onNavigate }: { campaign: Campaign; onNavigate: (view: string) => void }) {
  // The character shown in place of the list: a draft or a character from the chat, else the
  // one the GM picked; id null is a new one.
  const { open, pick, close, created } = useOpenRecord(campaign.id, true);
  const players = useCharacters(campaign.id, { isPlayer: true });
  // The campaign carries its system's name, not the id the sheet is keyed by.
  const systemId = useSystems().data?.find((system) => system.name === campaign.system)?.id;
  const unsaved = useDraftInbox((state) => state.unsaved);
  useScreenView({ page: "players", recordId: open?.id, creating: open !== null && open.id === null, unsaved });
  if (open)
    return (
      <CharacterPage
        key={open.key}
        assistantDraft={open.drafted}
        showPortrait={open.portrait}
        onCreated={created}
        campaignId={campaign.id}
        connections={open.id && <Connections campaignId={campaign.id} type="character" id={open.id} onNavigate={onNavigate} />}
        systemId={systemId}
        systemName={campaign.system}
        characterId={open.id}
        isPlayer
        listLabel="Party"
        onClose={close}
      />
    );
  return (
    <div className={styles.view}>
      <header className={styles.header}>
        <div className={styles.heading}>
          <PageTitle>Party</PageTitle>
          <p className={styles.sub}>The player characters and who plays them.</p>
        </div>
        <button type="button" className={styles.add} onClick={() => pick(null)}>
          Add Player
        </button>
      </header>
      <CardGrid query={players} empty="No player characters in this campaign yet.">
        {(character) => <CharacterCard character={character} onOpen={() => pick(character.id)} />}
      </CardGrid>
    </div>
  );
}
