import { useState } from "react";
import { type Campaign, useSystems } from "../../domains/campaign";
import { DocumentLibrary } from "../../domains/library";
import { useScreenView } from "../../lib/screenView";
import { PageTitle } from "../../ui/components";
import styles from "./Documents.module.css";

/** A document to scroll to and highlight, e.g. from a citation chip; without one, the upload zone. */
export type DocumentFocus = { documentId?: string; at: number };

export function Documents({ campaign, focus, onCheck }: { campaign: Campaign; focus: DocumentFocus | null; onCheck: (documentId: string) => void }) {
  // The GM's library is read by every campaign of theirs (ADR-0027); add to it from here too.
  const [chosen, setChosen] = useState<{ shelf: "campaign" | "library"; at: number }>({ shelf: "campaign", at: 0 });
  // A citation chip or "Add documents" opens This campaign, so a request newer than the tab choice wins.
  const shelf = focus && focus.at > chosen.at ? "campaign" : chosen.shelf;
  const setShelf = (next: "campaign" | "library") => setChosen({ shelf: next, at: focus?.at ?? 0 });
  // Files added from a campaign start on its system; the campaign carries the name, not the id.
  const systemId = useSystems().data?.find((system) => system.name === campaign.system)?.id;

  useScreenView({ page: "documents", filter: shelf });

  return (
    <div className={styles.view}>
      <header className={styles.header}>
        <PageTitle>Document Library</PageTitle>
        <p className={styles.sub}>
          {shelf === "campaign"
            ? "Upload rulebooks and notes — Quillbert answers from them."
            : "Your library: every one of your campaigns reads it."}
        </p>
      </header>
      <div className={styles.switch} role="tablist" aria-label="Which documents">
        {(
          [
            ["campaign", "This campaign"],
            ["library", "My library"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={shelf === id}
            className={shelf === id ? styles.tabActive : styles.tab}
            onClick={() => setShelf(id)}
          >
            {label}
          </button>
        ))}
      </div>
      {shelf === "campaign" ? (
        <DocumentLibrary source={{ campaignId: campaign.id }} focus={focus} onCheck={onCheck} />
      ) : (
        <DocumentLibrary source="library" defaultSystem={systemId} onCheck={onCheck} />
      )}
    </div>
  );
}
