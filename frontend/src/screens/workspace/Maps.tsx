import { useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import type { Campaign } from "../../domains/campaign";
import { useCharacters, useFactions } from "../../domains/cast";
import { MapView, createMap, mapsKey, useMaps, type LinkOption } from "../../domains/maps";
import { ApiError } from "../../lib/api";
import { PageTitle } from "../../ui/components";
import styles from "./Cast.module.css";
import own from "./Maps.module.css";

export function Maps({ campaign }: { campaign: Campaign }) {
  const queryClient = useQueryClient();
  const maps = useMaps(campaign.id);
  const npcs = useCharacters(campaign.id, { isPlayer: false });
  const players = useCharacters(campaign.id, { isPlayer: true });
  const factions = useFactions(campaign.id);
  // The map shown in place of the list.
  const [open, setOpen] = useState<number | null>(null);
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);

  const current = maps.data?.find((map) => map.id === open);
  if (current) {
    const links: LinkOption[] = [
      ...[...(npcs.data ?? []), ...(players.data ?? [])].map((c) => ({ type: "character" as const, id: Number(c.id), name: c.name })),
      ...(factions.data ?? []).map((f) => ({ type: "faction" as const, id: Number(f.id), name: f.name })),
      ...(maps.data ?? []).filter((map) => map.id !== current.id).map((map) => ({ type: "map" as const, id: map.id, name: map.name })),
    ];
    return <MapView key={current.id} campaignId={campaign.id} map={current} links={links} onOpenMap={setOpen} onClose={() => setOpen(null)} />;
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
