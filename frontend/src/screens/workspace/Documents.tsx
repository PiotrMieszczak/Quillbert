import { useState } from "react";
import { useLocation, useSearchParams } from "react-router";
import { checkDocument } from "../../domains/adventure";
import { useSystems } from "../../domains/campaign";
import { DocumentLibrary, NoteList, NotePage, useDocuments } from "../../domains/library";
import { useGoTo } from "../../lib/place";
import { useScreenView } from "../../lib/screenView";
import { PageTitle } from "../../ui/components";
import styles from "./Documents.module.css";
import type { PageProps } from "./page";

const SHELVES = [
  ["campaign", "This campaign", "documents", "Upload rulebooks, modules and your own files. Quillbert answers from them."],
  ["notes", "Notes", "documents?shelf=notes", "What you saved from your chats with Quillbert. It cites them as fact."],
  ["library", "My library", "documents?shelf=library", "Your library: every one of your campaigns reads it."],
] as const;

export function Documents(props: PageProps) {
  const { campaign, record } = props;
  // A note and a file share one kind of address, since a citation names either (ADR-0061).
  const isNote = useDocuments({ campaignId: campaign.id }).data?.some((document) => document.isNote && document.id === record);
  // Once open it stays, so a change in another tab never drops what is being written here.
  const [opened, setOpened] = useState<string | null>(null);
  if (isNote && opened !== record) setOpened(record);
  return record !== null && (isNote || opened === record) ? <NotePage campaignId={campaign.id} noteId={record} /> : <Shelves {...props} />;
}

function Shelves({ campaign, record }: PageProps) {
  const goTo = useGoTo();
  const check = (documentId: string) => {
    void checkDocument(campaign.id, documentId);
    goTo(`adventures/check/${documentId}`);
  };
  // The GM's library is read by every campaign of theirs (ADR-0027); add to it from here too.
  const asked = useSearchParams()[0].get("shelf");
  const [shelf, , , about] = SHELVES.find(([id]) => id === asked) ?? SHELVES[0];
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
        <p className={styles.sub}>{about}</p>
      </header>
      <div className={styles.switch} role="tablist" aria-label="Which documents">
        {SHELVES.map(([id, label, place]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={shelf === id}
            className={shelf === id ? styles.tabActive : styles.tab}
            onClick={() => goTo(place, { replace: true })}
          >
            {label}
          </button>
        ))}
      </div>
      {shelf === "notes" ? (
        <NoteList campaignId={campaign.id} />
      ) : shelf === "campaign" ? (
        <DocumentLibrary key="campaign" source={{ campaignId: campaign.id }} focus={focus} onCheck={check} onUploadClosed={() => goTo("documents", { replace: true })} />
      ) : (
        <DocumentLibrary key="library" source="library" defaultSystem={systemId} focus={focus} onCheck={check} onUploadClosed={() => goTo("documents?shelf=library", { replace: true })} />
      )}
    </div>
  );
}
