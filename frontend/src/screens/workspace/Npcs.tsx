import { Navigate, useLocation, useSearchParams } from "react-router";
import { NpcTalks, TalkButton } from "../../domains/assistant";
import { useSystems } from "../../domains/campaign";
import {
  CardGrid,
  CharacterCard,
  CharacterPage,
  dropIncoming,
  isMissing,
  RELATIONSHIPS,
  RelationshipFilter,
  useCharacter,
  useCharacters,
  useDraftInbox,
  useOpenRecord,
} from "../../domains/cast";
import { Connections } from "../../domains/relationships";
import { placePath, useGoTo } from "../../lib/place";
import { PlaceLink } from "../../lib/PlaceLink";
import { useScreenView } from "../../lib/screenView";
import { PageTitle } from "../../ui/components";
import styles from "./Cast.module.css";
import { Missing } from "./Missing";
import type { PageProps } from "./page";

export function Npcs({ campaign, record, talk }: PageProps) {
  const goTo = useGoTo();
  const [params] = useSearchParams();
  const relationship = RELATIONSHIPS.find((kind) => kind === params.get("relationship")) ?? null;
  // The list as the GM left it, for the way back.
  const list: string = useLocation().state?.list ?? "npcs";
  const { open, created } = useOpenRecord(campaign.id, false, record);
  const npcs = useCharacters(campaign.id, { isPlayer: false, relationship });
  const character = useCharacter(campaign.id, open?.id ?? null);
  const isPlayer = character.data?.isPlayer;
  // The campaign carries its system's name, not the id the sheet is keyed by.
  const systemId = useSystems().data?.find((system) => system.name === campaign.system)?.id;
  const unsaved = useDraftInbox((state) => state.unsaved);
  useScreenView({ page: "npcs", recordId: open?.id, creating: open !== null && open.id === null, unsaved, filter: open ? null : relationship });
  if (open && isPlayer) return <Navigate to={placePath(campaign.id, `players/${open.id}`)} replace />;
  if (open && !character.data && isMissing(character.error)) return <Missing what="NPC" list={list} label="NPCs" />;
  if (open)
    return (
      <CharacterPage
        key={open.key}
        assistantDraft={open.drafted}
        showPortrait={open.portrait}
        keepNote={open.keep}
        tab={talk === undefined ? undefined : "talks"}
        talk={{
          button: (who) => <TalkButton who={{ campaignId: campaign.id, characterId: Number(who.id), name: who.name, portrait: who.portrait }} />,
          tab: (who) => <NpcTalks who={{ campaignId: campaign.id, characterId: Number(who.id), name: who.name, portrait: who.portrait }} open={talk ? Number(talk) : null} />,
        }}
        campaignId={campaign.id}
        connections={open.id && <Connections campaignId={campaign.id} type="character" id={open.id} />}
        systemId={systemId}
        systemName={campaign.system}
        characterId={open.id}
        isPlayer={false}
        listLabel="NPCs"
        list={list}
        onRemoved={() => goTo(list, { replace: true, saved: true })}
        onCreated={(id) => {
          created(id);
          goTo(`npcs/${id}`, { replace: true, saved: true });
        }}
      />
    );
  const here = relationship ? `npcs?relationship=${relationship}` : "npcs";
  return (
    <div className={styles.view}>
      <header className={styles.header}>
        <div className={styles.heading}>
          <PageTitle>NPCs</PageTitle>
          <p className={styles.sub}>The cast the party has met, by how they stand toward it.</p>
        </div>
        <PlaceLink to="npcs/new" state={{ list: here }} className={styles.add} onClick={dropIncoming}>
          Add NPC
        </PlaceLink>
      </header>
      <RelationshipFilter value={relationship} onChange={(kind) => goTo(kind ? `npcs?relationship=${kind}` : "npcs", { replace: true })} />
      <CardGrid query={npcs} empty={relationship ? "No NPCs with this relationship yet." : "No NPCs in this campaign yet."}>
        {(character) => <CharacterCard character={character} to={`npcs/${character.id}`} state={{ list: here }} />}
      </CardGrid>
    </div>
  );
}
