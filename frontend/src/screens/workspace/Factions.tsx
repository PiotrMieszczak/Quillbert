import { useEffect, useState } from "react";
import type { Campaign } from "../../domains/campaign";
import { CardGrid, FactionCard, FactionPage, takeFactionInbox, useDraftInbox, useFactionInbox, useFactions } from "../../domains/cast";
import { Connections } from "../../domains/relationships";
import { useScreenView } from "../../lib/screenView";
import { PageTitle } from "../../ui/components";
import styles from "./Cast.module.css";

export function Factions({ campaign, onNavigate }: { campaign: Campaign; onNavigate: (view: string) => void }) {
  // The faction shown in place of the list; id null is a new one.
  const [open, setOpen] = useState<{ id: string | null } | null>(() => {
    // Opened from a map marker that links to a faction, or from the chat.
    const id = useFactionInbox.getState().show;
    return id === null ? null : { id };
  });
  // The chat may ask for one while this page is already open.
  const show = useFactionInbox((state) => state.show);
  if (show !== null && open?.id !== show) setOpen({ id: show });
  useEffect(() => {
    if (show !== null) takeFactionInbox();
  }, [show]);
  const unsaved = useDraftInbox((state) => state.unsaved);
  useScreenView({ page: "factions", recordId: open?.id, creating: open !== null && open.id === null, unsaved });
  const factions = useFactions(campaign.id);
  if (open)
    return (
      <FactionPage
        key={open.id ?? "new"}
        campaignId={campaign.id}
        factionId={open.id}
        onClose={() => setOpen(null)}
        connections={open.id && <Connections campaignId={campaign.id} type="faction" id={open.id} onNavigate={onNavigate} />}
      />
    );
  return (
    <div className={styles.view}>
      <header className={styles.header}>
        <div className={styles.heading}>
          <PageTitle>Factions</PageTitle>
          <p className={styles.sub}>The powers in play and where the party stands with each.</p>
        </div>
        <button type="button" className={styles.add} onClick={() => setOpen({ id: null })}>
          Add faction
        </button>
      </header>
      <CardGrid query={factions} empty="No factions in this campaign yet.">
        {(faction) => <FactionCard faction={faction} onOpen={() => setOpen({ id: faction.id })} />}
      </CardGrid>
    </div>
  );
}
