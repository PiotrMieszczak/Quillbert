import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import type { Campaign } from "../../domains/campaign";
import { useCharacters } from "../../domains/cast";
import {
  QUEST_STATUSES,
  QuestList,
  QuestPane,
  STATUS_LABEL,
  deleteQuest,
  emptyQuest,
  errorMessage,
  patchQuest,
  questsKey,
  recordQuestCreated,
  saveQuest,
  setQuestsUnsaved,
  takeQuestInbox,
  useQuestInbox,
  useQuests,
  type Quest,
  type QuestDraft,
  type QuestStatus,
} from "../../domains/quests";
import { useRegions } from "../../domains/regions";
import { Connections } from "../../domains/relationships";
import { useScreenView } from "../../lib/screenView";
import { PageTitle } from "../../ui/components";
import styles from "./Quests.module.css";

/** The Quest Log: status tabs over the tab's quests, the selected one open beside them
 *  (layout C, docs/design/overview.md §4). On a phone the open quest fills the view. */
export function Quests({ campaign, onNavigate }: { campaign: Campaign; onNavigate: (view: string) => void }) {
  const queryClient = useQueryClient();
  const quests = useQuests(campaign.id);
  const npcs = useCharacters(campaign.id, { isPlayer: false });
  const party = useCharacters(campaign.id, { isPlayer: true });
  const regions = useRegions(campaign.id);
  const [tab, setTab] = useState<QuestStatus>("inprogress");
  const [picked, setPicked] = useState<string | null>(null);
  // A new quest being written, in place of the selected one.
  const [creating, setCreating] = useState<QuestDraft | null>(null);
  // On a phone: the pane, not the list, is showing.
  const [paneOpen, setPaneOpen] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  // The chat draft the new quest came from, so its card shows the quest once saved (ADR-0037).
  const [creatingOrigin, setCreatingOrigin] = useState<string | null>(null);
  const incoming = useQuestInbox((state) => state.incoming);
  const show = useQuestInbox((state) => state.show);

  const all = quests.data ?? [];
  const inTab = all.filter((quest) => quest.status === tab);
  const selected = creating ? null : (inTab.find((quest) => quest.id === picked) ?? all.find((quest) => quest.id === picked && paneOpen) ?? inTab[0] ?? null);
  const people = [...(party.data ?? []), ...(npcs.data ?? [])].map(({ id, name }) => ({ id, name }));
  // A place is named with the one it sits in, so two "Market Square"s stay apart.
  const places = (regions.data ?? []).map((region, _, all) => {
    const within = all.find((other) => other.id === region.parentId);
    return { id: region.id, name: within ? `${region.name} (${within.name})` : region.name };
  });
  useScreenView({ page: "quests", recordId: selected?.id, creating: creating !== null, unsaved: dirty || creating !== null, filter: tab });
  const refresh = () => queryClient.invalidateQueries({ queryKey: questsKey(campaign.id) });

  /** Unsaved writing is never thrown away by a click elsewhere. */
  const guard = (go: () => void) => {
    if (dirty || creating) {
      setNotice("Save or discard the open quest first.");
      return;
    }
    setNotice(null);
    go();
  };
  const open = (id: string) =>
    guard(() => {
      const quest = all.find((other) => other.id === id);
      if (quest && quest.status !== tab) setTab(quest.status);
      setPicked(id);
      setPaneOpen(true);
    });
  const start = (draft: QuestDraft) =>
    guard(() => {
      setCreatingOrigin(null);
      setCreating(draft);
      setPaneOpen(true);
    });
  const step = async (quest: Quest) => {
    // The open quest's unsaved writing would send the old count back on Save.
    if (dirty && selected?.id === quest.id) {
      setNotice("Save or discard the open quest first, or use its own +1 step.");
      return;
    }
    setBusyId(quest.id);
    setListError(null);
    try {
      await patchQuest(campaign.id, quest.id, { stepsDone: quest.stepsDone + 1 });
      await refresh();
    } catch (failure) {
      setListError(errorMessage(failure));
    } finally {
      setBusyId(null);
    }
  };

  // Quillbert never replaces unsaved writing (ADR-0037 decision 6).
  useEffect(() => {
    setQuestsUnsaved(dirty || creating !== null);
  }, [dirty, creating]);
  useEffect(() => () => setQuestsUnsaved(false), []);
  // "Edit on page" on a chat draft opens it here in the create state, and "Open" on a created
  // quest's card shows it in its tab: each once per click, adjusted during render.
  const [seen, setSeen] = useState<{ draft: number | null; show: number | null }>({ draft: null, show: null });
  if (incoming && incoming.campaignId === campaign.id && incoming.at !== seen.draft) {
    setSeen({ ...seen, draft: incoming.at });
    setCreating(incoming.draft);
    setCreatingOrigin(incoming.origin);
    setNotice(null);
    setPaneOpen(true);
  }
  const shown = show && show.at !== seen.show ? all.find((quest) => quest.id === show.id) : undefined;
  if (show && shown) {
    setSeen({ ...seen, show: show.at });
    setTab(shown.status);
    setPicked(shown.id);
    setPaneOpen(true);
  }

  const counts = Object.fromEntries(QUEST_STATUSES.map((status) => [status, all.filter((quest) => quest.status === status).length]));
  const newStatus: QuestStatus = tab === "inprogress" ? "inprogress" : "available";

  return (
    <div className={styles.view}>
      <header className={styles.header}>
        <PageTitle>Quest Log</PageTitle>
        <button type="button" className={styles.add} onClick={() => start(emptyQuest(newStatus))}>
          New quest
        </button>
      </header>
      <div className={styles.tabs} role="tablist" aria-label="Quest status">
        {QUEST_STATUSES.map((status) => (
          <button
            key={status}
            type="button"
            role="tab"
            aria-selected={status === tab}
            className={status === tab ? styles.tabOn : styles.tab}
            onClick={() =>
              guard(() => {
                setTab(status);
                setPicked(null);
                setPaneOpen(false);
              })
            }
          >
            {STATUS_LABEL[status]}
            <span className={styles.tabCount}>{counts[status]}</span>
          </button>
        ))}
      </div>
      {notice && (
        <p className={styles.notice} role="status">
          {notice}
        </p>
      )}
      {quests.isPending ? (
        <p className={styles.muted}>Loading quests…</p>
      ) : quests.error ? (
        <div className={styles.loadError} role="alert">
          <span>{errorMessage(quests.error)}</span>
          <button type="button" className={styles.retry} onClick={() => void quests.refetch()}>
            Try again
          </button>
        </div>
      ) : (
        <div className={paneOpen ? `${styles.split} ${styles.paneOpen}` : styles.split}>
          <div className={styles.listCol}>
            {inTab.length ? (
              <QuestList quests={inTab} all={all} selectedId={selected?.id ?? null} onSelect={open} onStep={(quest) => void step(quest)} busyId={busyId} />
            ) : (
              <p className={styles.empty}>{all.length ? `No ${STATUS_LABEL[tab].toLowerCase()} quests.` : "No quests in this campaign yet. Start one with New quest."}</p>
            )}
            {listError && (
              <p className={styles.listError} role="alert">
                {listError}
              </p>
            )}
          </div>
          <div className={styles.paneCol}>
            {(creating || selected) && (
              <QuestPane
                connections={!creating && selected && <Connections campaignId={campaign.id} type="quest" id={selected.id} onNavigate={onNavigate} />}
                key={creating ? "new" : selected!.id}
                quest={creating ? null : selected}
                start={creating ?? emptyQuest()}
                all={all}
                people={people}
                places={places}
                onSave={async (draft) => {
                  const saved = await saveQuest(campaign.id, creating ? null : selected!.id, draft);
                  if (creating && creatingOrigin) recordQuestCreated(creatingOrigin, saved.id);
                  await refresh();
                  return saved;
                }}
                onQuick={async (changes) => {
                  await patchQuest(campaign.id, selected!.id, changes);
                  await refresh();
                  // A quest whose status changed follows itself to its new tab.
                  if (changes.status) {
                    setTab(changes.status);
                    setPicked(selected!.id);
                  }
                }}
                onDelete={async () => {
                  await deleteQuest(campaign.id, selected!.id);
                  setDirty(false);
                  setPicked(null);
                  setPaneOpen(false);
                  await refresh();
                }}
                onDone={(savedId) => {
                  const status = creating?.status;
                  setCreating(null);
                  setCreatingOrigin(null);
                  takeQuestInbox();
                  setDirty(false);
                  setNotice(null);
                  if (savedId && status) {
                    setTab(status);
                    setPicked(savedId);
                  } else setPaneOpen(false);
                }}
                onOpen={open}
                onAddSubquest={(parentId) => start(emptyQuest(newStatus, parentId))}
                onDirty={(value) => {
                  setDirty(value);
                  if (!value) setNotice(null);
                }}
                onBack={() => guard(() => setPaneOpen(false))}
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
}
