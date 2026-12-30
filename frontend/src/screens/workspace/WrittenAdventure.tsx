import { useEffect, useState } from "react";
import { useSearchParams } from "react-router";
import {
  ADVENTURE_STATUS_LABEL,
  AdventureForm,
  AdventureStory,
  closeDesk,
  draftOf,
  emptyAdventure,
  isDirty,
  isSavedId,
  LAYOUTS,
  markSavedAs,
  NEW,
  newScene,
  openDesk,
  openUnsavedScene,
  recordAdventureCreated,
  showAdventure,
  undoFill,
  useAdventures,
  useCheck,
  useDeleteAdventure,
  useDesk,
  useSaveAdventure,
  write,
  type Adventure,
  type Records,
} from "../../domains/adventure";
import type { Campaign } from "../../domains/campaign";
import { useCharacters, useFactions } from "../../domains/cast";
import { errorMessage, useQuests } from "../../domains/quests";
import { useRegions } from "../../domains/regions";
import { useGoTo } from "../../lib/place";
import { PlaceLink } from "../../lib/PlaceLink";
import { useScreenView } from "../../lib/screenView";
import { PageTitle } from "../../ui/components";
import styles from "./Adventures.module.css";
import { Missing } from "./Missing";

/** One adventure the GM writes here (ADR-0054): read as saved, or open for changes. The writing
 *  lives in a store, so it survives a look at another page; only Save sends it. */
export function WrittenAdventure({ campaign, record }: { campaign: Campaign; record: string }) {
  const adventures = useAdventures(campaign.id);
  const adventure = adventures.data?.find(({ id }) => id === record) ?? null;
  const desk = useDesk(campaign.id, record);
  const created = useDesk(campaign.id, NEW)?.savedAs;
  // The new adventure's form stood until its own page did.
  useEffect(() => {
    if (created && created === record) closeDesk(campaign.id, NEW);
  }, [campaign.id, record, created]);

  if (record === NEW) return desk ? <Page campaign={campaign} adventure={null} /> : <Layouts campaign={campaign} />;
  if (adventure) return <Page campaign={campaign} adventure={adventure} />;
  if (adventures.isError) {
    return (
      <p className={styles.error} role="alert">
        Couldn’t load the adventure: {errorMessage(adventures.error)}{" "}
        <button type="button" className={styles.quiet} onClick={() => void adventures.refetch()}>
          Try again
        </button>
      </p>
    );
  }
  // A list read before the adventure was made is no proof that it is missing.
  if (adventures.isFetching) return <p className={styles.muted}>Opening the adventure…</p>;
  return <Missing what="adventure" list="adventures" label="Adventures" />;
}

const Back = () => (
  <PlaceLink className={styles.back} to="adventures">
    ‹ All adventures
  </PlaceLink>
);

function Layouts({ campaign }: { campaign: Campaign }) {
  useScreenView({ page: "adventures", creating: true });
  useEffect(() => {
    showAdventure({ campaignId: campaign.id, id: NEW, scene: null });
    return () => showAdventure(null);
  }, [campaign.id]);
  return (
    <div className={styles.view}>
      <div>
        <Back />
        <PageTitle>New adventure</PageTitle>
        <p className={styles.sub}>Pick a layout to start from. It only puts empty scenes on the line: rename, move or remove any of them.</p>
      </div>
      <ul className={styles.layouts}>
        {LAYOUTS.map(({ id, name, about, beats }) => (
          <li key={id}>
            <button type="button" className={styles.layout} onClick={() => openDesk(campaign.id, NEW, emptyAdventure(beats))}>
              <b>{name}</b>
              {about}
              {beats.length > 0 && <span className={styles.muted}>{beats.join(", ")}</span>}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The adventure as written, and Quillbert's check of what is saved. */
export function AdventureTabs({ campaignId, adventure, open }: { campaignId: string; adventure: Adventure; open: "adventure" | "check" }) {
  const check = useCheck(campaignId, adventure.sourceId ?? "");
  const holes = check?.status === "ready" ? check.review.holes.length : 0;
  if (!adventure.sourceId) return null;
  return (
    <nav className={styles.tabs} aria-label="Adventure">
      <PlaceLink className={styles.tab} to={`adventures/${adventure.id}`} aria-current={open === "adventure" ? "page" : undefined}>
        Adventure
      </PlaceLink>
      <PlaceLink className={styles.tab} to={`adventures/check/${adventure.sourceId}`} aria-current={open === "check" ? "page" : undefined}>
        Check
        {holes > 0 && (
          <span className={styles.holes} role="img" aria-label={holes === 1 ? "1 plot hole" : `${holes} plot holes`}>
            {holes}
          </span>
        )}
      </PlaceLink>
    </nav>
  );
}

function useRecords(campaignId: string): Records {
  const npcs = useCharacters(campaignId, { isPlayer: false });
  const party = useCharacters(campaignId, { isPlayer: true });
  const factions = useFactions(campaignId);
  const regions = useRegions(campaignId);
  const at = (page: string, list: { id: string; name: string }[] = []) => list.map(({ id, name }) => ({ id, name, to: `${page}/${id}` }));
  const places = regions.data ?? [];
  return {
    characters: [...at("npcs", npcs.data), ...at("players", party.data)],
    factions: at("factions", factions.data),
    // A place is named with the one it sits in, so two "Market Square"s stay apart.
    regions: places.map(({ id, name, parentId }) => {
      const within = places.find((other) => other.id === parentId);
      return { id, name: within ? `${name} (${within.name})` : name, to: `regions/${id}` };
    }),
  };
}

function Page({ campaign, adventure }: { campaign: Campaign; adventure: Adventure | null }) {
  const id = adventure?.id ?? NEW;
  const desk = useDesk(campaign.id, id);
  const goTo = useGoTo();
  const [params, setParams] = useSearchParams();
  const records = useRecords(campaign.id);
  const quests = useQuests(campaign.id);
  const save = useSaveAdventure(campaign.id);
  const remove = useDeleteAdventure(campaign.id);
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const scenes = desk?.draft.scenes ?? adventure?.scenes ?? [];
  const openId = (scenes.find((scene) => scene.id === desk?.scene) ?? scenes.find((scene) => scene.id === params.get("scene")) ?? scenes[0])?.id ?? null;
  const dirty = isDirty(desk);
  useScreenView({ page: "adventures", recordId: adventure?.id, sceneId: openId && isSavedId(openId) ? Number(openId) : null, creating: !adventure, unsaved: dirty });
  useEffect(() => {
    showAdventure({ campaignId: campaign.id, id, scene: openId });
    return () => showAdventure(null);
  }, [campaign.id, id, openId]);

  /** A saved scene opens by the address, a new one by the store. */
  const open = (sceneId: string) => {
    const saved = isSavedId(sceneId);
    openUnsavedScene(campaign.id, id, saved ? null : sceneId);
    if (saved) setParams({ scene: sceneId }, { replace: true });
  };
  const addScene = () => {
    const { draft } = desk ?? openDesk(campaign.id, id, draftOf(adventure!));
    const scene = newScene();
    // Read, the line grows at its end; written, after the open scene.
    const at = desk ? draft.scenes.findIndex((one) => one.id === openId) + 1 || draft.scenes.length : draft.scenes.length;
    write(campaign.id, id, { ...draft, scenes: draft.scenes.toSpliced(at, 0, scene) });
    open(scene.id);
  };
  const removeScene = (sceneId: string) => {
    if (!desk) return;
    const at = scenes.findIndex((scene) => scene.id === sceneId);
    const left = scenes.toSpliced(at, 1);
    write(campaign.id, id, { ...desk.draft, scenes: left });
    const next = left[Math.min(at, left.length - 1)];
    if (next) open(next.id);
  };
  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (failure) {
      setError(errorMessage(failure));
      setBusy(false);
    }
  };
  const onSave = () =>
    void run(async () => {
      const at = scenes.findIndex((scene) => scene.id === openId);
      const saved = await save(adventure?.id ?? null, desk!.draft);
      if (adventure) closeDesk(campaign.id, id);
      else {
        markSavedAs(campaign.id, saved.id);
        if (desk!.origin) recordAdventureCreated(desk!.origin, saved.id);
      }
      setBusy(false);
      goTo(`adventures/${saved.id}${saved.scenes[at] ? `?scene=${saved.scenes[at].id}` : ""}`, { replace: true, saved: true });
    });
  const onDiscard = () => {
    setError(null);
    closeDesk(campaign.id, id);
    if (!adventure) goTo("adventures", { replace: true });
  };

  const place = records.regions.find((region) => region.id === adventure?.regionId);
  const missing = desk && !desk.draft.title.trim() ? "Give the adventure a title to save it." : null;
  return (
    <div className={styles.view}>
      <div>
        <Back />
        {desk ? (
          <PageTitle className={styles.name}>{adventure ? "Edit adventure" : "New adventure"}</PageTitle>
        ) : (
          adventure && (
            <>
              <div className={styles.top}>
                <PageTitle className={styles.name}>{adventure.title}</PageTitle>
                <div className={styles.actions}>
                  {deleting ? (
                    <span className={styles.actions} role="group" aria-label="Delete this adventure?">
                      <span className={styles.muted}>Delete it and all its scenes? Its quests, people and places stay.</span>
                      <button type="button" className={styles.secondary} autoFocus onClick={() => setDeleting(false)}>
                        Keep
                      </button>
                      <button
                        type="button"
                        className={styles.danger}
                        disabled={busy}
                        onClick={() =>
                          void run(async () => {
                            await remove(adventure.id);
                            goTo("adventures", { replace: true });
                          })
                        }
                      >
                        Delete
                      </button>
                    </span>
                  ) : (
                    <button type="button" className={styles.plain} onClick={() => setDeleting(true)}>
                      Delete
                    </button>
                  )}
                  <button type="button" className={styles.secondary} onClick={() => openDesk(campaign.id, id, draftOf(adventure))}>
                    Edit
                  </button>
                  <button type="button" className={styles.primary} onClick={addScene}>
                    Add scene
                  </button>
                </div>
              </div>
              <p className={styles.facts}>
                <span className={styles.tag}>{ADVENTURE_STATUS_LABEL[adventure.status]}</span>
                {adventure.levelRange && <span>Levels {adventure.levelRange}</span>}
                {place && <PlaceLink to={place.to}>{place.name}</PlaceLink>}
              </p>
              <AdventureTabs campaignId={campaign.id} adventure={adventure} open="adventure" />
            </>
          )
        )}
      </div>

      {desk ? (
        <AdventureForm draft={desk.draft} ideas={desk.ideas} notes={desk.notes} records={records} busy={busy} openId={openId} onOpen={open} onWrite={(draft, touched) => write(campaign.id, id, draft, touched)} onAddScene={addScene} onRemoveScene={removeScene} />
      ) : (
        adventure && (
          <AdventureStory
            adventure={adventure}
            records={records}
            quests={(quests.data ?? []).filter((quest) => quest.adventureId === adventure.id).map((quest) => ({ id: quest.id, name: quest.title, to: `quests/${quest.id}` }))}
            openId={openId}
            onOpen={open}
          />
        )
      )}
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
      {desk && (
        <div className={styles.bar} role="group" aria-label="Save">
          <span className={styles.barNote} role="status">
            {missing ?? (desk.undo ? "Quillbert’s changes are in dashed gold. Not saved yet." : dirty ? "Not saved yet." : "")}
          </span>
          {desk.undo && (
            <button type="button" className={styles.secondary} disabled={busy} onClick={() => undoFill(campaign.id, id)}>
              Undo Quillbert’s changes
            </button>
          )}
          <button type="button" className={styles.secondary} disabled={busy} onClick={onDiscard}>
            {dirty ? "Discard" : "Cancel"}
          </button>
          <button type="button" className={styles.primary} disabled={busy || missing !== null || (adventure !== null && !dirty)} onClick={onSave}>
            {busy ? "Saving…" : adventure ? "Save changes" : "Create adventure"}
          </button>
        </div>
      )}
    </div>
  );
}
