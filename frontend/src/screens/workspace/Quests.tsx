import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useSearchParams } from "react-router";
import { useAdventures } from "../../domains/adventure";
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
  type QuestStatus,
} from "../../domains/quests";
import { useRegions } from "../../domains/regions";
import { Connections } from "../../domains/relationships";
import { useGoTo } from "../../lib/place";
import { PlaceLink } from "../../lib/PlaceLink";
import { useScreenView } from "../../lib/screenView";
import { PageTitle } from "../../ui/components";
import { Missing } from "./Missing";
import type { PageProps } from "./page";
import styles from "./Quests.module.css";

/** The Quest Log: status tabs over the tab's quests, the selected one open beside them
 *  (layout C, docs/design/overview.md §4). On a phone the open quest fills the view. */
export function Quests({ campaign, record }: PageProps) {
  const goTo = useGoTo();
  const [params] = useSearchParams();
  const queryClient = useQueryClient();
  const quests = useQuests(campaign.id);
  const npcs = useCharacters(campaign.id, { isPlayer: false });
  const party = useCharacters(campaign.id, { isPlayer: true });
  const regions = useRegions(campaign.id);
  const adventures = useAdventures(campaign.id);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  const incoming = useQuestInbox((state) => state.incoming);

  const all = quests.data ?? [];
  const creating = record === "new";
  const opened = creating ? null : (all.find((quest) => quest.id === record) ?? null);
  // An open quest sits in its own status's tab, also after its status changed.
  const tab: QuestStatus = opened?.status ?? QUEST_STATUSES.find((status) => status === params.get("status")) ?? "inprogress";
  const inTab = all.filter((quest) => quest.status === tab);
  // With no quest in the address the tab's first one shows beside the list; a phone shows the list.
  const selected = creating ? null : (opened ?? (record === null ? (inTab[0] ?? null) : null));
  // The chat draft being written, so its card shows the quest once saved (ADR-0037).
  const drafted = creating && incoming?.campaignId === campaign.id ? incoming : null;
  // Another draft sent from the chat, or another parent, is another form.
  const [draftAt, setDraftAt] = useState(0);
  if (drafted ? drafted.at !== draftAt : !creating && draftAt !== 0) setDraftAt(drafted?.at ?? 0);
  const parentId = params.get("parent");
  const paneKey = creating ? `new ${draftAt} ${parentId}` : (selected?.id ?? null);
  // Which pane has unsaved writing; another pane starts clean.
  const [dirtyPane, setDirtyPane] = useState<string | null>(null);
  if (dirtyPane !== null && dirtyPane !== paneKey) setDirtyPane(null);
  const dirty = dirtyPane !== null && dirtyPane === paneKey;
  const people = [...(party.data ?? []), ...(npcs.data ?? [])].map(({ id, name }) => ({ id, name }));
  // A place is named with the one it sits in, so two "Market Square"s stay apart.
  const places = (regions.data ?? []).map((region, _, all) => {
    const within = all.find((other) => other.id === region.parentId);
    return { id: region.id, name: within ? `${region.name} (${within.name})` : region.name };
  });
  // An empty new form is nothing to lose.
  const unsaved = dirty || drafted !== null;
  useScreenView({ page: "quests", recordId: selected?.id, creating, unsaved, filter: tab });
  const refresh = () => queryClient.invalidateQueries({ queryKey: questsKey(campaign.id) });

  const step = async (quest: Quest) => {
    setNotice(null);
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
    setQuestsUnsaved(unsaved);
  }, [unsaved]);
  useEffect(() => () => setQuestsUnsaved(false), []);
  const counts = Object.fromEntries(QUEST_STATUSES.map((status) => [status, all.filter((quest) => quest.status === status).length]));
  const newStatus: QuestStatus = tab === "inprogress" ? "inprogress" : "available";
  const list = `quests?status=${tab}`;
  if (record && !creating && quests.data && !opened) return <Missing what="quest" list="quests" label="the Quest Log" />;

  return (
    <div className={styles.view}>
      <header className={styles.header}>
        <PageTitle>Quest Log</PageTitle>
        {/* A draft waiting for the form stays in the chat; this starts an empty one. */}
        <PlaceLink to={`quests/new?status=${newStatus}`} className={styles.add} onClick={() => !creating && takeQuestInbox()}>
          New quest
        </PlaceLink>
      </header>
      <div className={styles.tabs} role="tablist" aria-label="Quest status">
        {QUEST_STATUSES.map((status) => (
          <button
            key={status}
            type="button"
            role="tab"
            aria-selected={status === tab}
            className={status === tab ? styles.tabOn : styles.tab}
            onClick={() => goTo(`quests?status=${status}`, { replace: record === null })}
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
        <div className={record ? `${styles.split} ${styles.paneOpen}` : styles.split}>
          <div className={styles.listCol}>
            {inTab.length ? (
              <QuestList quests={inTab} all={all} selectedId={selected?.id ?? null} onStep={(quest) => void step(quest)} busyId={busyId} />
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
                connections={!creating && selected && <Connections campaignId={campaign.id} type="quest" id={selected.id} />}
                key={paneKey}
                quest={selected}
                start={drafted?.draft ?? emptyQuest(newStatus, parentId)}
                all={all}
                people={people}
                places={places}
                adventures={(adventures.data ?? []).map(({ id, title }) => ({ id, name: title }))}
                onSave={async (draft) => {
                  const saved = await saveQuest(campaign.id, selected?.id ?? null, draft);
                  if (drafted?.origin) recordQuestCreated(drafted.origin, saved.id);
                  await refresh();
                  return saved;
                }}
                onQuick={async (changes) => {
                  await patchQuest(campaign.id, selected!.id, changes);
                  await refresh();
                  // A quest whose status changed follows itself to its new tab.
                  if (changes.status) goTo(`quests/${selected!.id}`, { replace: true, saved: true });
                }}
                onDelete={async () => {
                  await deleteQuest(campaign.id, selected!.id);
                  goTo(list, { replace: true, saved: true });
                  await refresh();
                }}
                onDone={(savedId) => {
                  takeQuestInbox();
                  goTo(savedId ? `quests/${savedId}` : list, { replace: true, saved: true });
                }}
                onDirty={(value) => {
                  setDirtyPane(value ? paneKey : null);
                  setNotice(null);
                  // Writing on the tab's first quest gives it its address.
                  if (value && record === null) goTo(`quests/${selected!.id}`, { replace: true, saved: true });
                }}
                list={list}
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
}
