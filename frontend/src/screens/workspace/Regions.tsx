import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import type { Campaign } from "../../domains/campaign";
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
  type Region,
  type RegionDraft,
} from "../../domains/regions";
import { Connections } from "../../domains/relationships";
import { useScreenView } from "../../lib/screenView";
import { PageTitle } from "../../ui/components";
import styles from "./Regions.module.css";

/** Regions, layout B (docs/design/overview.md §4): one place's page at a time, with breadcrumbs
 *  over it and the whole tree in a column beside it. On a phone the tree is a view of its own. */
export function Regions({ campaign, onNavigate }: { campaign: Campaign; onNavigate: (view: string) => void }) {
  const queryClient = useQueryClient();
  const regions = useRegions(campaign.id);
  const [picked, setPicked] = useState<string | null>(null);
  // A new place being written, in place of the open one.
  const [creating, setCreating] = useState<RegionDraft | null>(null);
  // On a phone: the tree, not the page, is showing.
  const [treeOpen, setTreeOpen] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  // The chat draft the new place came from, so its card shows the place once saved (ADR-0037).
  const [creatingOrigin, setCreatingOrigin] = useState<string | null>(null);
  const incoming = useRegionInbox((state) => state.incoming);
  const show = useRegionInbox((state) => state.show);

  const all = regions.data ?? [];
  const current = creating ? null : (all.find((region) => region.id === picked) ?? all.find((region) => region.parentId === null) ?? all[0] ?? null);
  useScreenView({ page: "regions", recordId: current?.id, creating: creating !== null, unsaved: dirty || creating !== null });
  const refresh = () => queryClient.invalidateQueries({ queryKey: regionsKey(campaign.id) });

  /** Unsaved writing is never thrown away by a click elsewhere. */
  const guard = (go: () => void) => {
    if (dirty || creating) {
      setNotice("Save or discard this place first.");
      return;
    }
    setNotice(null);
    go();
  };
  const open = (id: string) =>
    guard(() => {
      setPicked(id);
      setTreeOpen(false);
    });
  const start = (parent: Region | null) =>
    guard(() => {
      setCreating(emptyRegion(parent?.id ?? null, kindInside(parent?.kind)));
      setTreeOpen(false);
    });

  // Quillbert never replaces unsaved writing (ADR-0037 decision 6).
  useEffect(() => {
    setRegionsUnsaved(dirty || creating !== null);
  }, [dirty, creating]);
  useEffect(() => () => setRegionsUnsaved(false), []);
  // "Edit on page" on a chat draft opens it here in the create state, and "Open" on a created
  // place's card shows its page: each once per click, adjusted during render.
  const [seen, setSeen] = useState<{ draft: number | null; show: number | null }>({ draft: null, show: null });
  if (incoming && incoming.campaignId === campaign.id && incoming.at !== seen.draft) {
    setSeen({ ...seen, draft: incoming.at });
    setCreating(incoming.draft);
    setCreatingOrigin(incoming.origin);
    setNotice(null);
    setTreeOpen(false);
  }
  const shown = show && show.at !== seen.show ? all.find((region) => region.id === show.id) : undefined;
  if (show && shown) {
    setSeen({ ...seen, show: show.at });
    setPicked(shown.id);
    setTreeOpen(false);
  }

  const crumbs = current ? ancestorsOf(all, current.id) : creating?.parentId ? [...ancestorsOf(all, creating.parentId), ...all.filter((region) => region.id === creating.parentId)] : [];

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
              <button type="button" className={styles.add} onClick={() => start(null)}>
                New place
              </button>
            </div>
            {all.length ? <RegionTree regions={all} currentId={current?.id ?? null} onOpen={open} /> : <p className={styles.treeEmpty}>No places yet.</p>}
          </nav>
          <div className={styles.pageCol}>
            <div className={styles.crumbBar}>
              <button type="button" className={styles.allPlaces} onClick={() => guard(() => setTreeOpen(true))}>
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
                        <button type="button" className={styles.crumb} onClick={() => open(region.id)}>
                          {region.name}
                        </button>
                      </li>
                    ))}
                    <li aria-current="page" className={styles.crumbHere}>
                      {current ? current.name : creating?.name.trim() || "New place"}
                    </li>
                  </ol>
                </nav>
              )}
            </div>
            {notice && (
              <p className={styles.notice} role="status">
                {notice}
              </p>
            )}
            {creating || current ? (
              <RegionPage
                connections={!creating && current && <Connections campaignId={campaign.id} type="region" id={current.id} onNavigate={onNavigate} />}
                key={creating ? "new" : current!.id}
                region={creating ? null : current}
                start={creating ?? emptyRegion()}
                all={all}
                onSave={async (draft) => {
                  const saved = await saveRegion(campaign.id, creating ? null : current!.id, draft);
                  if (creating && creatingOrigin) recordRegionCreated(creatingOrigin, saved.id);
                  await refresh();
                  return saved;
                }}
                onDelete={async () => {
                  const parentId = current!.parentId;
                  await deleteRegion(campaign.id, current!.id);
                  setDirty(false);
                  setPicked(parentId);
                  await refresh();
                  // Quests set here, and map markers linked here, lost their place on the server.
                  await queryClient.invalidateQueries({ queryKey: questsKey(campaign.id) });
                  await queryClient.invalidateQueries({ queryKey: mapsKey(campaign.id) });
                }}
                onDone={(savedId) => {
                  setCreating(null);
                  setCreatingOrigin(null);
                  takeRegionInbox();
                  setDirty(false);
                  setNotice(null);
                  if (savedId) setPicked(savedId);
                }}
                onOpen={open}
                onAddInside={start}
                onDirty={(value) => {
                  setDirty(value);
                  if (!value) setNotice(null);
                }}
              />
            ) : (
              <div className={styles.empty}>
                <p>No places in this campaign yet. Start with the biggest one, such as the realm or the city, and add places inside it.</p>
                <button type="button" className={styles.add} onClick={() => start(null)}>
                  New place
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
