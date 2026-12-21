import { useQueryClient } from "@tanstack/react-query";
import { useState, type CSSProperties } from "react";
import { regionsKey, saveRegion, useRegions } from "../../api/regions";
import {
  REGION_DRAFT_LABELS,
  dropRegionFromChat,
  offerRegionDraft,
  recordRegionCreated,
  resolveRegionDraft,
  useRegionInbox,
  type AssistantRegionDraft,
  type RegionDraftField,
} from "../../model/assistantDraft";
import { errorMessage } from "../../model/errorMessage";
import { KIND_LABEL, KIND_TONE } from "../../model/types";
import { RegionTile } from "../RegionBits";
import styles from "./RegionDraftCard.module.css";

/** The order fields read in; the name is the card's heading. */
const ORDER: RegionDraftField[] = ["kind", "parentName", "isNotable", "summary", "description", "readAloud"];

type RegionDraftCardProps = {
  campaignId: string;
  /** Where the draft came from: the reply and its tool call. */
  origin: string;
  /** Show the Regions page, where an opened draft is. */
  onShowRegions: () => void;
  onOpen: (id: string) => void;
};

/** A place Quillbert drafted, under the reply that drafted it (ADR-0037, AG-UI generative UI).
 *  Every field shows its source or an Idea mark. Nothing is saved until the GM clicks Create,
 *  the ordinary create call (BND-007); "Edit on page" opens the Regions page's create state.
 *  Once created, the card shows the saved place. */
export function RegionDraftCard({ campaignId, origin, onShowRegions, onOpen }: RegionDraftCardProps) {
  const drafted = useRegionInbox((state) => state.chat[origin]);
  const createdId = useRegionInbox((state) => state.created[origin]);
  const query = useRegions(campaignId);
  const regions = query.data ?? [];
  // Until the places have loaded, the named parent can't be matched: no note, no Create.
  const loading = query.isPending;
  const queryClient = useQueryClient();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /** The Regions page never loses unsaved writing, so say why nothing happens. */
  const open = (id: string) => {
    if (useRegionInbox.getState().unsaved) {
      setError("Save or discard the place you’re writing first.");
      return;
    }
    setError(null);
    onOpen(id);
  };

  if (createdId || !drafted || drafted.campaignId !== campaignId) {
    const region = regions.find((candidate) => candidate.id === createdId);
    if (!region) return null;
    const parent = regions.find((candidate) => candidate.id === region.parentId);
    return (
      <article className={styles.card} style={{ "--tone": KIND_TONE[region.kind] } as CSSProperties} aria-label={`Created ${region.name}`}>
        <p className={styles.kicker}>✓ Created place</p>
        <div className={styles.head}>
          <RegionTile kind={region.kind} size="large" />
          <div className={styles.titles}>
            <h3 className={styles.name}>{region.name}</h3>
            <p className={styles.from}>{parent ? `${KIND_LABEL[region.kind]} in ${parent.name}` : KIND_LABEL[region.kind]}</p>
          </div>
        </div>
        {region.summary && <p className={styles.summary}>{region.summary}</p>}
        {error && (
          <p className={styles.error} role="alert">
            {error}
          </p>
        )}
        <div className={styles.actions}>
          <button type="button" className={styles.secondary} onClick={() => open(region.id)}>
            Open {region.name}
          </button>
        </div>
      </article>
    );
  }

  const { draft, parentMissing, parentAmbiguous } = resolveRegionDraft(drafted, regions);
  const create = async () => {
    setSaving(true);
    setError(null);
    try {
      const saved = await saveRegion(campaignId, null, draft);
      await queryClient.invalidateQueries({ queryKey: regionsKey(campaignId) });
      recordRegionCreated(origin, saved.id);
    } catch (failure) {
      setError(`${draft.name} was not created. ${errorMessage(failure)} You can fix it on the page.`);
    } finally {
      setSaving(false);
    }
  };
  const edit = () => {
    if (!offerRegionDraft(draft, campaignId, origin)) {
      setError("Save or discard the place you’re writing first.");
      return;
    }
    onShowRegions();
  };
  const nameSources = drafted.sources.name ?? [];

  return (
    <article className={styles.card} style={{ "--tone": KIND_TONE[draft.kind] } as CSSProperties} aria-label={`Draft of ${draft.name}`}>
      <p className={styles.kicker}>Draft place · not saved</p>
      <div className={styles.head}>
        <RegionTile kind={draft.kind} size="large" />
        <div className={styles.titles}>
          <h3 className={styles.name}>{draft.name}</h3>
          <p className={nameSources.length ? styles.from : styles.idea}>{nameSources.length ? `Name from ${nameSources.join(" · ")}` : "✦ Name is an idea"}</p>
        </div>
      </div>
      <DraftFields drafted={drafted} />
      {!loading && parentMissing && <p className={styles.note}>No place in your campaign is called “{parentMissing}”, so this is created at the top. Move it on the page.</p>}
      {!loading && parentAmbiguous && <p className={styles.note}>More than one place is called “{parentAmbiguous}”, so this is created at the top. Pick which on the page.</p>}
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
      <div className={styles.actions}>
        <button type="button" className={styles.primary} onClick={() => void create()} disabled={saving || loading}>
          {saving ? "Creating…" : `Create ${draft.name}`}
        </button>
        <button type="button" className={styles.secondary} onClick={edit} disabled={saving}>
          Edit on page
        </button>
        <button type="button" className={styles.secondary} onClick={() => dropRegionFromChat(origin)} disabled={saving}>
          Discard
        </button>
      </div>
    </article>
  );
}

/** Each field Quillbert filled, with its value and where it came from, or an Idea mark when it is
 *  not from the GM's material (ADR-0026, ADR-0037). */
function DraftFields({ drafted }: { drafted: AssistantRegionDraft }) {
  const shown = ORDER.filter((field) => field in drafted.sources);
  return (
    <dl className={styles.fields}>
      {shown.map((field) => {
        const names = drafted.sources[field] ?? [];
        return (
          <div key={field} className={styles.field}>
            <dt>{REGION_DRAFT_LABELS[field]}</dt>
            <dd>
              <p>
                {field === "kind"
                  ? KIND_LABEL[drafted.region.kind]
                  : field === "isNotable"
                    ? "Yes: shown under Notable here"
                    : field === "parentName"
                      ? drafted.parentName
                      : drafted.region[field as "summary" | "description" | "readAloud"]}
              </p>
              <p className={names.length ? styles.from : styles.idea}>{names.length ? `From ${names.join(" · ")}` : "✦ Idea, not from your material"}</p>
            </dd>
          </div>
        );
      })}
    </dl>
  );
}
