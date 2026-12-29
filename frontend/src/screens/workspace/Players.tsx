import { Navigate } from "react-router";
import { useSystems } from "../../domains/campaign";
import { CardGrid, CharacterCard, CharacterPage, dropIncoming, isMissing, useCharacter, useCharacters, useDraftInbox, useOpenRecord } from "../../domains/cast";
import { Connections } from "../../domains/relationships";
import { placePath, useGoTo } from "../../lib/place";
import { PlaceLink } from "../../lib/PlaceLink";
import { useScreenView } from "../../lib/screenView";
import { PageTitle } from "../../ui/components";
import styles from "./Cast.module.css";
import { Missing } from "./Missing";
import type { PageProps } from "./page";

export function Players({ campaign, record }: PageProps) {
  const goTo = useGoTo();
  const { open, created } = useOpenRecord(campaign.id, true, record);
  const players = useCharacters(campaign.id, { isPlayer: true });
  const character = useCharacter(campaign.id, open?.id ?? null);
  const isPlayer = character.data?.isPlayer;
  // The campaign carries its system's name, not the id the sheet is keyed by.
  const systemId = useSystems().data?.find((system) => system.name === campaign.system)?.id;
  const unsaved = useDraftInbox((state) => state.unsaved);
  useScreenView({ page: "players", recordId: open?.id, creating: open !== null && open.id === null, unsaved });
  if (open && isPlayer === false) return <Navigate to={placePath(campaign.id, `npcs/${open.id}`)} replace />;
  if (open && !character.data && isMissing(character.error)) return <Missing what="player character" list="players" label="Party" />;
  if (open)
    return (
      <CharacterPage
        key={open.key}
        assistantDraft={open.drafted}
        showPortrait={open.portrait}
        campaignId={campaign.id}
        connections={open.id && <Connections campaignId={campaign.id} type="character" id={open.id} />}
        systemId={systemId}
        systemName={campaign.system}
        characterId={open.id}
        isPlayer
        listLabel="Party"
        list="players"
        onRemoved={() => goTo("players", { replace: true, saved: true })}
        onCreated={(id) => {
          created(id);
          goTo(`players/${id}`, { replace: true, saved: true });
        }}
      />
    );
  return (
    <div className={styles.view}>
      <header className={styles.header}>
        <div className={styles.heading}>
          <PageTitle>Party</PageTitle>
          <p className={styles.sub}>The player characters and who plays them.</p>
        </div>
        <PlaceLink to="players/new" className={styles.add} onClick={dropIncoming}>
          Add Player
        </PlaceLink>
      </header>
      <CardGrid query={players} empty="No player characters in this campaign yet.">
        {(character) => <CharacterCard character={character} to={`players/${character.id}`} />}
      </CardGrid>
    </div>
  );
}
