import { useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { useSearchParams } from "react-router";
import { useCharacters, useFactions } from "../../domains/cast";
import { MapView, createMap, mapsKey, useMapInbox, useMaps, type LinkOption } from "../../domains/maps";
import { RegionPreview, useRegions } from "../../domains/regions";
import { ApiError } from "../../lib/api";
import { useGoTo } from "../../lib/place";
import { PlaceLink } from "../../lib/PlaceLink";
import { useScreenView } from "../../lib/screenView";
import { PageTitle } from "../../ui/components";
import styles from "./Cast.module.css";
import own from "./Maps.module.css";
import { Missing } from "./Missing";
import type { PageProps } from "./page";

export function Maps({ campaign, record }: PageProps) {
  const goTo = useGoTo();
  const [params] = useSearchParams();
  const queryClient = useQueryClient();
  const maps = useMaps(campaign.id);
  const npcs = useCharacters(campaign.id, { isPlayer: false });
  const players = useCharacters(campaign.id, { isPlayer: true });
  const factions = useFactions(campaign.id);
  const regions = useRegions(campaign.id);
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);

  const current = maps.data?.find((map) => String(map.id) === record);
  const markerId = Number(params.get("marker")) || null;
  const unsaved = useMapInbox((state) => state.unsaved);
  useScreenView({ page: "maps", recordId: current?.id, markerId: current ? markerId : null, unsaved });
  if (current) {
    const places = regions.data ?? [];
    const links: LinkOption[] = [
      ...places.map((region) => {
        const within = places.find((other) => other.id === region.parentId) ?? null;
        // Place names repeat, so the list says where each one sits.
        const name = within ? `${region.name}, in ${within.name}` : region.name;
        return { type: "region" as const, id: Number(region.id), name, place: `regions/${region.id}`, preview: <RegionPreview region={region} within={within} /> };
      }),
      ...[...(npcs.data ?? []), ...(players.data ?? [])].map((c) => ({ type: "character" as const, id: Number(c.id), name: c.name, place: `${c.player ? "players" : "npcs"}/${c.id}` })),
      ...(factions.data ?? []).map((f) => ({ type: "faction" as const, id: Number(f.id), name: f.name, place: `factions/${f.id}` })),
      ...(maps.data ?? []).filter((map) => map.id !== current.id).map((map) => ({ type: "map" as const, id: map.id, name: map.name, place: `maps/${map.id}` })),
    ];
    return (
      <MapView
        key={current.id}
        campaignId={campaign.id}
        map={current}
        links={links}
        selected={markerId}
        onSelect={(id, dropped) => goTo(id === null ? `maps/${current.id}` : `maps/${current.id}?marker=${id}`, { replace: true, saved: dropped })}
        onDeleted={() => goTo("maps", { replace: true, saved: true })}
      />
    );
  }
  if (record && maps.isPending) return <p className={styles.sub}>Loading the map…</p>;
  if (record && maps.data) return <Missing what="map" list="maps" label="Maps" />;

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
    goTo(`maps/${created.id}`);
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
            <PlaceLink to={`maps/${map.id}`} className={own.card}>
              <span className={own.cardName}>{map.name}</span>
              <span className={styles.sub}>{map.imageUrl ? "Open map" : "No image yet"}</span>
            </PlaceLink>
          </li>
        ))}
      </ul>
    </div>
  );
}
