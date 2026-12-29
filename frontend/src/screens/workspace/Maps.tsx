import { useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import type { Campaign } from "../../domains/campaign";
import { showCharacter, showFaction, useCharacters, useFactions } from "../../domains/cast";
import { MapView, closeMap, createMap, mapsKey, openMapAt, useMapInbox, useMaps, type LinkOption } from "../../domains/maps";
import { RegionPreview, showRegion, useRegions } from "../../domains/regions";
import { ApiError } from "../../lib/api";
import { useScreenView } from "../../lib/screenView";
import { PageTitle } from "../../ui/components";
import styles from "./Cast.module.css";
import own from "./Maps.module.css";

export function Maps({ campaign, onNavigate }: { campaign: Campaign; onNavigate: (view: string) => void }) {
  const queryClient = useQueryClient();
  const maps = useMaps(campaign.id);
  const npcs = useCharacters(campaign.id, { isPlayer: false });
  const players = useCharacters(campaign.id, { isPlayer: true });
  const factions = useFactions(campaign.id);
  const regions = useRegions(campaign.id);
  // The map shown in place of the list; it stays open while the GM visits another page.
  const open = useMapInbox((state) => (state.open?.campaignId === campaign.id ? state.open.mapId : null));
  const setOpen = (id: number) => openMapAt(campaign.id, id);
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);

  const current = maps.data?.find((map) => map.id === open);
  const markerId = useMapInbox((state) => state.open?.markerId ?? null);
  const unsaved = useMapInbox((state) => state.unsaved);
  useScreenView({ page: "maps", recordId: current?.id, markerId: current ? markerId : null, unsaved });
  if (current) {
    const places = regions.data ?? [];
    const links: LinkOption[] = [
      ...places.map((region) => {
        const within = places.find((other) => other.id === region.parentId) ?? null;
        // Place names repeat, so the list says where each one sits.
        const name = within ? `${region.name}, in ${within.name}` : region.name;
        return { type: "region" as const, id: Number(region.id), name, preview: <RegionPreview region={region} within={within} /> };
      }),
      ...[...(npcs.data ?? []), ...(players.data ?? [])].map((c) => ({ type: "character" as const, id: Number(c.id), name: c.name })),
      ...(factions.data ?? []).map((f) => ({ type: "faction" as const, id: Number(f.id), name: f.name })),
      ...(maps.data ?? []).filter((map) => map.id !== current.id).map((map) => ({ type: "map" as const, id: map.id, name: map.name })),
    ];
    const openLink = ({ type, id }: LinkOption) => {
      if (type === "map") return setOpen(id);
      if (type === "faction") {
        showFaction(String(id));
        return onNavigate("factions");
      }
      if (type === "region") return void (showRegion(String(id)) && onNavigate("regions"));
      const isPlayer = (players.data ?? []).some((player) => Number(player.id) === id);
      if (showCharacter(String(id), isPlayer)) onNavigate(isPlayer ? "players" : "npcs");
    };
    return <MapView key={current.id} campaignId={campaign.id} map={current} links={links} onOpenLink={openLink} onClose={closeMap} />;
  }

  const add = async (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim()) return;
    setError(null);
    let created;
    try {
      created = await createMap(campaign.id, name.trim());
    } catch (failure) {
      setError(failure instanceof ApiError ? failure.message : "Check your connection and try again.");
      return;
    }
    setName("");
    await queryClient.invalidateQueries({ queryKey: mapsKey(campaign.id) });
    setOpen(created.id);
  };

  return (
    <div className={styles.view}>
      <header className={styles.header}>
        <div className={styles.heading}>
          <PageTitle>Maps</PageTitle>
          <p className={styles.sub}>Your reference atlas: pin places and what you know about them.</p>
        </div>
        <form className={own.add} onSubmit={(event) => void add(event)}>
          <input aria-label="New map name" placeholder="New map name" maxLength={120} value={name} onChange={(event) => setName(event.target.value)} />
          <button type="submit" className={styles.add} disabled={!name.trim()}>
            Add map
          </button>
        </form>
      </header>
      {error && (
        <p role="alert" className={own.error}>
          {error}
        </p>
      )}
      {maps.isError && <p className={styles.sub}>The maps could not be loaded.</p>}
      {maps.data?.length === 0 && <p className={styles.sub}>No maps in this campaign yet.</p>}
      <ul className={own.list}>
        {maps.data?.map((map) => (
          <li key={map.id}>
            <button type="button" className={own.card} onClick={() => setOpen(map.id)}>
              <span className={own.cardName}>{map.name}</span>
              <span className={styles.sub}>{map.imageUrl ? "Open map" : "No image yet"}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
