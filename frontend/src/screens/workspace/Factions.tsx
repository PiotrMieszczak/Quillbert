import { CardGrid, FactionCard, FactionPage, useDraftInbox, useFactions } from "../../domains/cast";
import { Connections } from "../../domains/relationships";
import { useGoTo } from "../../lib/place";
import { PlaceLink } from "../../lib/PlaceLink";
import { useScreenView } from "../../lib/screenView";
import { PageTitle } from "../../ui/components";
import styles from "./Cast.module.css";
import { Missing } from "./Missing";
import type { PageProps } from "./page";

export function Factions({ campaign, record }: PageProps) {
  const goTo = useGoTo();
  const id = record === "new" ? null : record;
  const unsaved = useDraftInbox((state) => state.unsaved);
  useScreenView({ page: "factions", recordId: id, creating: record === "new", unsaved });
  const factions = useFactions(campaign.id);
  if (id && factions.data && !factions.data.some((faction) => faction.id === id)) return <Missing what="faction" list="factions" label="Factions" />;
  if (record)
    return (
      <FactionPage
        key={record}
        campaignId={campaign.id}
        factionId={id}
        onCreated={(made) => goTo(`factions/${made}`, { replace: true, saved: true })}
        onRemoved={() => goTo("factions", { replace: true, saved: true })}
        connections={id && <Connections campaignId={campaign.id} type="faction" id={id} />}
      />
    );
  return (
    <div className={styles.view}>
      <header className={styles.header}>
        <div className={styles.heading}>
          <PageTitle>Factions</PageTitle>
          <p className={styles.sub}>The powers in play and where the party stands with each.</p>
        </div>
        <PlaceLink to="factions/new" className={styles.add}>
          Add faction
        </PlaceLink>
      </header>
      <CardGrid query={factions} empty="No factions in this campaign yet.">
        {(faction) => <FactionCard faction={faction} to={`factions/${faction.id}`} />}
      </CardGrid>
    </div>
  );
}
