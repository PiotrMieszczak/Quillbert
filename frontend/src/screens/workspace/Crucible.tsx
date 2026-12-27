import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import type { Campaign } from "../../domains/campaign";
import {
  EncounterList,
  ForecastView,
  ReplayView,
  Setup,
  crucibleStyles as styles,
  deleteEncounter,
  discard,
  encountersKey,
  enterCampaign,
  forgetDeleted,
  isUnsaved,
  missingStats,
  markSaved,
  openNew,
  openSaved,
  problems,
  run,
  saveEncounter,
  setMounted,
  showTab,
  useCrucible,
  useEncounters,
  type CrucibleTab,
} from "../../domains/crucible";
import { PageTitle } from "../../ui/components";
import page from "./Quests.module.css";

const TABS: [CrucibleTab, string][] = [
  ["list", "Encounters"],
  ["setup", "Set up"],
  ["forecast", "Forecast"],
  ["replay", "Replay"],
];

/** Crucible: build a fight, run it 1,000 times, replay any one (ADR-0038, docs/design/overview.md).
 *  Quillbert drives the same state from the chat (ADR-0040); only Save encounter stores anything. */
export function Crucible({ campaign }: { campaign: Campaign }) {
  const queryClient = useQueryClient();
  const encounters = useEncounters(campaign.id);
  const state = useCrucible();
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  useEffect(() => {
    enterCampaign(campaign.id);
    setMounted(true);
    return () => setMounted(false);
  }, [campaign.id]);

  const unsaved = isUnsaved(state);
  const refresh = () => queryClient.invalidateQueries({ queryKey: encountersKey(campaign.id) });
  const save = async () => {
    if (!state.draft) return;
    setSaving(true);
    setSaveError(null);
    try {
      markSaved(await saveEncounter(campaign.id, state.saved?.id ?? null, state.draft));
      await refresh();
    } catch (failure) {
      setSaveError(failure instanceof Error ? failure.message : "Couldn’t save it.");
    } finally {
      setSaving(false);
    }
  };
  const available: Record<CrucibleTab, boolean> = { list: true, setup: campaign.crucible && !!state.draft, forecast: campaign.crucible && !!state.forecast, replay: campaign.crucible && !!state.replay };
  const tab = available[state.tab] ? state.tab : "list";
  const subtitle = {
    list: "Forecast a fight before the table plays it.",
    setup: `Set up${unsaved ? " · unsaved" : ""}`,
    forecast: `Forecast${unsaved ? " · unsaved draft" : ""}`,
    replay: state.replay ? `Replay · fight ${state.replay.index + 1} of ${state.forecast?.fights ?? 1000}` : "Replay",
  }[tab];
  const blocked = state.draft ? problems(state.draft) : [];

  return (
    <div className={page.view}>
      <header className={page.header}>
        <div>
          <PageTitle>{tab === "list" || !state.draft ? "Crucible" : state.draft.name || "Untitled encounter"}</PageTitle>
          <span className={styles.meta}>{subtitle}</span>
        </div>
        <div className={styles.segment} role="tablist" aria-label="Crucible">
          {TABS.map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} disabled={!available[id]} className={tab === id ? styles.segOn : styles.seg} onClick={() => showTab(id)}>
              {label}
            </button>
          ))}
        </div>
      </header>
      {state.error && (
        <p className={styles.error} role="alert">
          {state.error}
        </p>
      )}
      {tab === "list" && (
        <>
          {!campaign.crucible && (
            <p className={styles.banner} role="status">
              Crucible can’t fight {campaign.system} yet. Its rules cover D&amp;D 2024 only, so any numbers here would be wrong for this campaign.
            </p>
          )}
          <div className={styles.actions}>
            {campaign.crucible && (
              <button type="button" className={page.add} onClick={openNew}>
                New encounter
              </button>
            )}
            {campaign.crucible && state.draft && unsaved && (
              <button type="button" className={styles.button} onClick={() => showTab("setup")}>
                Back to {state.draft.name || "the open encounter"}
              </button>
            )}
          </div>
          {encounters.isPending ? (
            <p className={styles.meta}>Loading encounters…</p>
          ) : encounters.error ? (
            <p className={styles.error} role="alert">
              {encounters.error.message}
            </p>
          ) : (
            <EncounterList
              encounters={encounters.data}
              onOpen={!campaign.crucible ? null : (e) => {
                if (state.draft && unsaved && state.saved?.id !== e.id) {
                  setSaveError("Save or discard the open encounter first.");
                  showTab("setup");
                  return;
                }
                openSaved(e);
              }}
              onDelete={async (e) => {
                await deleteEncounter(campaign.id, e.id);
                forgetDeleted(e.id);
                await refresh();
              }}
            />
          )}
        </>
      )}
      {tab === "setup" && (
        <>
          <Setup campaignId={campaign.id} />
          {saveError && (
            <p className={styles.error} role="alert">
              {saveError}
            </p>
          )}
          <div className={`${styles.actions} ${styles.actionsEnd}`}>
            {blocked.length > 0 && <span className={styles.meta}>{blocked.join(" ")}</span>}
            {unsaved && (
              <button type="button" className={styles.link} onClick={discard}>
                Discard changes
              </button>
            )}
            <button type="button" className={styles.button} disabled={saving || !unsaved || !state.draft?.name.trim() || state.draft.combatants.some((c) => missingStats(c).length > 0)} onClick={() => void save()}>
              {saving ? "Saving…" : state.saved && !unsaved ? "Saved" : "Save encounter"}
            </button>
            <button type="button" className={styles.primary} disabled={state.running || blocked.length > 0} onClick={() => void run()}>
              {state.running ? "Running…" : "Run 1,000 fights"}
            </button>
          </div>
        </>
      )}
      {tab === "forecast" && <ForecastView />}
      {tab === "replay" && <ReplayView />}
    </div>
  );
}
