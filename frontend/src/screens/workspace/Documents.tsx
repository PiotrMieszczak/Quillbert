import { useLocation, useSearchParams } from "react-router";
import { checkDocument } from "../../domains/adventure";
import { useSystems } from "../../domains/campaign";
import { DocumentLibrary } from "../../domains/library";
import { useGoTo } from "../../lib/place";
import { useScreenView } from "../../lib/screenView";
import { PageTitle } from "../../ui/components";
import styles from "./Documents.module.css";
import type { PageProps } from "./page";

export function Documents({ campaign, record }: PageProps) {
  const goTo = useGoTo();
  const check = (documentId: string) => {
    void checkDocument(campaign.id, documentId);
    goTo(`adventures/check/${documentId}`);
  };
  // The GM's library is read by every campaign of theirs (ADR-0027); add to it from here too.
  const shelf = useSearchParams()[0].get("shelf") === "library" ? "library" : "campaign";
  // An address names the document to scroll to and flash, or "new" for the upload popup. The key
  // changes on every visit, so following the same citation again flashes it again.
  const { key } = useLocation();
  const focus = record === null ? null : { documentId: record === "new" ? undefined : record, at: key };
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
            onClick={() => goTo(id === "library" ? "documents?shelf=library" : "documents", { replace: true })}
          >
            {label}
          </button>
        ))}
      </div>
      {shelf === "campaign" ? (
        <DocumentLibrary key="campaign" source={{ campaignId: campaign.id }} focus={focus} onCheck={check} onUploadClosed={() => goTo("documents", { replace: true })} />
      ) : (
        <DocumentLibrary key="library" source="library" defaultSystem={systemId} focus={focus} onCheck={check} onUploadClosed={() => goTo("documents?shelf=library", { replace: true })} />
      )}
    </div>
  );
}
