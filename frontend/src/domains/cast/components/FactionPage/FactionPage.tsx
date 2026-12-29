import { useQueryClient } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { deleteFaction, factionsKey, saveFaction, useFactions } from "../../api/factions";
import { emptyFaction, type FactionDraft } from "../../model/types";
import { errorMessage, Fields, Panel, Prose, RecordMessage, RecordPage, Row, Secret } from "../RecordPage";

type FactionPageProps = {
  /** Beside a saved record: how it is connected to others (ADR-0048). */
  connections?: ReactNode;
  campaignId: string;
  /** null creates a new faction. */
  factionId: string | null;
  /** A new faction was saved. */
  onCreated: (id: string) => void;
  onRemoved: () => void;
};

/** One faction, in the same frame as a character (docs/design/overview.md §4 → Detail views). */
export function FactionPage({ campaignId, factionId, onCreated, onRemoved, connections }: FactionPageProps) {
  const isNew = factionId === null;
  const queryClient = useQueryClient();
  const factions = useFactions(campaignId);
  // What was typed since the last save; null means the page shows what is saved.
  const [draft, setDraft] = useState<FactionDraft | null>(isNew ? emptyFaction() : null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const saved = factions.data?.find((faction) => faction.id === factionId);
  const shown = draft ?? saved;
  if (!shown) return <RecordMessage listLabel="Factions" list="factions" error={factions.error && errorMessage(factions.error)} />;

  const set = <K extends keyof FactionDraft>(key: K, value: FactionDraft[K]) => setDraft({ ...shown, [key]: value });
  const text = (key: Exclude<keyof FactionDraft, "relationship">) => ({
    value: shown[key],
    onChange: (value: string) => set(key, value),
  });

  const run = async <T,>(action: () => Promise<T>, done: (result: T) => void) => {
    setBusy(true);
    setError(null);
    try {
      const result = await action();
      await queryClient.invalidateQueries({ queryKey: factionsKey(campaignId) });
      done(result);
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  };

  return (
    <RecordPage
      listLabel="Factions"
      list="factions"
      name={shown.name}
      onName={(value) => set("name", value)}
      namePlaceholder="Name this faction"
      subtitle={shown.type}
      onSubtitle={(value) => set("type", value)}
      subtitlePlaceholder="Type, e.g. Merchant guild"
      relationship={shown.relationship}
      onRelationship={(value) => set("relationship", value)}
      isNew={isNew}
      dirty={draft !== null}
      unsaved={draft !== null && (!isNew || JSON.stringify(draft) !== JSON.stringify(emptyFaction()))}
      busy={busy}
      canSave={shown.name.trim() !== ""}
      saveLabel={isNew ? "Create faction" : "Save changes"}
      error={error}
      onSave={() => void run(() => saveFaction(campaignId, factionId, shown), (stored) => (isNew ? onCreated(stored.id) : setDraft(null)))}
      onDiscard={() => {
        setDraft(null);
        setError(null);
      }}
      onRemove={() => void run(() => deleteFaction(campaignId, factionId!).then(onRemoved), () => {})}
      tabs={[
        {
          key: "overview",
          label: "Overview",
          content: (
            <Panel title="Purpose">
              <Prose label="Motto" {...text("motto")} placeholder="What they say about themselves" />
              <Prose label="Goal" {...text("goal")} placeholder="What they are working toward" />
              <Fields>
                <Row label="Influence" {...text("influence")} placeholder="High, Unknown…" />
                <Row label="Reach" {...text("reach")} placeholder="Old Quarter, Everywhere…" />
              </Fields>
            </Panel>
          ),
        },
      ]}
      pills={[shown.influence && `Influence: ${shown.influence}`, shown.reach && `Reach: ${shown.reach}`]}
      aside={
        <>
          <Secret {...text("notes")} />
          {!isNew && connections}
        </>
      }
    />
  );
}
