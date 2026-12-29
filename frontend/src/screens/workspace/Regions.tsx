import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useSearchParams } from "react-router";
import { mapsKey } from "../../domains/maps";
import { questsKey } from "../../domains/quests";
import {
  RegionPage,
  RegionTree,
  ancestorsOf,
  deleteRegion,
  emptyRegion,
  errorMessage,
  kindInside,
  recordRegionCreated,
  regionsKey,
  saveRegion,
  setRegionsUnsaved,
  takeRegionInbox,
  useRegionInbox,
  useRegions,
} from "../../domains/regions";
import { Connections } from "../../domains/relationships";
import { useGoTo } from "../../lib/place";
import { PlaceLink } from "../../lib/PlaceLink";
import { useScreenView } from "../../lib/screenView";
import { PageTitle } from "../../ui/components";
import { Missing } from "./Missing";
import type { PageProps } from "./page";
import styles from "./Regions.module.css";

/** Regions, layout B (docs/design/overview.md §4): one place's page at a time, with breadcrumbs
 *  over it and the whole tree in a column beside it. On a phone the tree is a view of its own. */
export function Regions({ campaign, record }: PageProps) {
  const goTo = useGoTo();
  const [params] = useSearchParams();
  const queryClient = useQueryClient();
  const regions = useRegions(campaign.id);
  const incoming = useRegionInbox((state) => state.incoming);

  const all = regions.data ?? [];
  const creating = record === "new";
  // With no place in the address, the top one opens.
  const current = creating ? null : ((record ? all.find((region) => region.id === record) : (all.find((region) => region.parentId === null) ?? all[0])) ?? null);
  // The chat draft being written, so its card shows the place once saved (ADR-0037).
  const drafted = creating && incoming?.campaignId === campaign.id ? incoming : null;
  const inside = all.find((region) => region.id === params.get("parent"));
  const start = drafted?.draft ?? emptyRegion(inside?.id ?? null, kindInside(inside?.kind));
  // On a phone the tree shows in place of the page it was opened from, until a place is picked.
  const [treeAt, setTreeAt] = useState<string | null | undefined>(undefined);
  if (treeAt !== undefined && treeAt !== record) setTreeAt(undefined);
  const treeOpen = treeAt === record;
  // Another draft sent from the chat, or another parent, is another form.
  const [draftAt, setDraftAt] = useState(0);
  if (drafted ? drafted.at !== draftAt : !creating && draftAt !== 0) setDraftAt(drafted?.at ?? 0);
  const pageKey = creating ? `new ${draftAt} ${params.get("parent")}` : (current?.id ?? null);
  // Which page has unsaved writing; another page starts clean.
  const [dirtyPage, setDirtyPage] = useState<string | null>(null);
  if (dirtyPage !== null && dirtyPage !== pageKey) setDirtyPage(null);
  const dirty = dirtyPage !== null && dirtyPage === pageKey;
  // An empty new form is nothing to lose.
  const unsaved = dirty || drafted !== null;
  useScreenView({ page: "regions", recordId: current?.id, creating, unsaved });
  const refresh = () => queryClient.invalidateQueries({ queryKey: regionsKey(campaign.id) });

  // Quillbert never replaces unsaved writing (ADR-0037 decision 6).
  useEffect(() => {
    setRegionsUnsaved(unsaved);
  }, [unsaved]);
  useEffect(() => () => setRegionsUnsaved(false), []);
  const crumbs = current ? ancestorsOf(all, current.id) : creating && start.parentId ? [...ancestorsOf(all, start.parentId), ...all.filter((region) => region.id === start.parentId)] : [];
  if (record && !creating && regions.data && !current) return <Missing what="place" list="regions" label="Regions" />;

  return (
    <div className={styles.view}>
      {regions.isPending ? (
        <p className={styles.muted}>Loading places…</p>
      ) : regions.error ? (
        <div className={styles.loadError} role="alert">
          <span>{errorMessage(regions.error)}</span>
          <button type="button" className={styles.retry} onClick={() => void regions.refetch()}>
            Try again
          </button>
        </div>
      ) : (
        <div className={treeOpen ? `${styles.hub} ${styles.treeShown}` : styles.hub}>
          <nav className={styles.treeCol} aria-label="All places">
            <div className={styles.treeHead}>
              <PageTitle>Regions</PageTitle>
              {/* A draft waiting for the form stays in the chat; this starts an empty one. */}
              <PlaceLink to="regions/new" className={styles.add} onClick={() => !creating && takeRegionInbox()}>
                New place
              </PlaceLink>
            </div>
            {all.length ? <RegionTree regions={all} currentId={current?.id ?? null} /> : <p className={styles.treeEmpty}>No places yet.</p>}
          </nav>
          <div className={styles.pageCol}>
            <div className={styles.crumbBar}>
              <button type="button" className={styles.allPlaces} onClick={() => setTreeAt(record)}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" aria-hidden>
                  <path d="M4 6h16M4 12h10M4 18h13" />
                </svg>
                All places
              </button>
              {(current || creating) && (
                <nav aria-label="Where this place sits">
                  <ol className={styles.crumbs}>
                    {crumbs.map((region) => (
                      <li key={region.id}>
                        <PlaceLink to={`regions/${region.id}`} className={styles.crumb}>
                          {region.name}
                        </PlaceLink>
                      </li>
                    ))}
                    <li aria-current="page" className={styles.crumbHere}>
                      {current ? current.name : start.name.trim() || "New place"}
                    </li>
                  </ol>
                </nav>
              )}
            </div>
            {creating || current ? (
              <RegionPage
                connections={!creating && current && <Connections campaignId={campaign.id} type="region" id={current.id} />}
                key={pageKey}
                region={current}
                start={start}
                all={all}
                onSave={async (draft) => {
                  const saved = await saveRegion(campaign.id, current?.id ?? null, draft);
                  if (drafted?.origin) recordRegionCreated(drafted.origin, saved.id);
                  await refresh();
                  return saved;
                }}
                onDelete={async () => {
                  const parentId = current!.parentId;
                  await deleteRegion(campaign.id, current!.id);
                  goTo(parentId ? `regions/${parentId}` : "regions", { replace: true, saved: true });
                  await refresh();
                  // Quests set here, and map markers linked here, lost their place on the server.
                  await queryClient.invalidateQueries({ queryKey: questsKey(campaign.id) });
                  await queryClient.invalidateQueries({ queryKey: mapsKey(campaign.id) });
                }}
                onDone={(savedId) => {
                  takeRegionInbox();
                  goTo(savedId ? `regions/${savedId}` : inside ? `regions/${inside.id}` : "regions", { replace: true, saved: true });
                }}
                onDirty={(value) => {
                  setDirtyPage(value ? pageKey : null);
                  // Writing on the top place gives it its address.
                  if (value && record === null) goTo(`regions/${current!.id}`, { replace: true, saved: true });
                }}
              />
            ) : (
              <div className={styles.empty}>
                <p>No places in this campaign yet. Start with the biggest one, such as the realm or the city, and add places inside it.</p>
                <PlaceLink to="regions/new" className={styles.add}>
                  New place
                </PlaceLink>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
