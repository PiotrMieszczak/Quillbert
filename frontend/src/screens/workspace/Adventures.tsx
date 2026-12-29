import { useEffect, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router";
import { ALL_PAGES, checkDocument, findingIn, findingKey, firstOpen, PageRange, pagesRead, showing, Storyline, useCheck, type Pages } from "../../domains/adventure";
import type { Campaign } from "../../domains/campaign";
import { useDocuments, type LibraryDocument } from "../../domains/library";
import { useScreenView } from "../../lib/screenView";
import { PageTitle } from "../../ui/components";
import styles from "./Adventures.module.css";

/** Adventures (docs/design/overview.md → Adventures): pick an uploaded one, and Quillbert reads the
 *  whole of it for plot hooks and plot holes. The address names the file and the open finding. */
export function Adventures({ campaign }: { campaign: Campaign }) {
  const { recordId } = useParams();
  const here = useDocuments({ campaignId: campaign.id });
  const library = useDocuments("library");
  const files = [...(here.data ?? []), ...(library.data ?? [])];
  const file = files.find(({ id }) => id === recordId);

  if (recordId !== undefined && file) return <CheckPage key={file.id} campaign={campaign} file={file} />;
  return <Picker campaign={campaign} shelves={{ here, library }} missing={recordId !== undefined} />;
}

type Shelf = ReturnType<typeof useDocuments>;

function Picker({ campaign, shelves, missing }: { campaign: Campaign; shelves: { here: Shelf; library: Shelf }; missing: boolean }) {
  useScreenView({ page: "adventures" });
  const both = [shelves.here, shelves.library];
  const failed = both.find((shelf) => shelf.isError);
  const loading = both.some((shelf) => shelf.isPending);
  const empty = both.every((shelf) => shelf.data?.length === 0);
  return (
    <div className={styles.view}>
      <header>
        <PageTitle>Adventures</PageTitle>
        <p className={styles.sub}>Pick an adventure you uploaded. Quillbert reads all of it and shows its hooks, its plot holes and ideas to fix them.</p>
      </header>
      {loading && (
        <p className={styles.muted} role="status">
          Loading your files…
        </p>
      )}
      {failed && (
        <p className={styles.error} role="alert">
          Couldn’t load your files: {failed.error?.message}{" "}
          <button type="button" className={styles.quiet} onClick={() => both.forEach((shelf) => void shelf.refetch())}>
            Try again
          </button>
        </p>
      )}
      {missing && !loading && !failed && (
        <p className={styles.error} role="status">
          That file is no longer here. It may have been removed, or it is in another campaign.
        </p>
      )}
      {empty && (
        <div className={styles.empty}>
          <p>Nothing uploaded yet. Add an adventure on the Documents page, then check it here.</p>
          <Link className={styles.primary} to={`/c/${campaign.id}/documents`}>
            Go to Documents
          </Link>
        </div>
      )}
      <FileList title="This campaign" files={shelves.here.data ?? []} campaignId={campaign.id} />
      <FileList title="My library" files={shelves.library.data ?? []} campaignId={campaign.id} />
    </div>
  );
}

function FileList({ title, files, campaignId }: { title: string; files: LibraryDocument[]; campaignId: string }) {
  if (files.length === 0) return null;
  return (
    <section className={styles.shelf}>
      <h2>{title}</h2>
      <ul>
        {files.map((file) => (
          <li key={file.id}>
            {file.status === "Indexed" ? (
              <Link className={styles.file} to={`/c/${campaignId}/adventures/check/${file.id}`}>
                <span className={styles.fileName}>{file.name}</span>
                <span className={styles.muted}>{file.pages === null ? file.kind : file.pages === 1 ? "1 page" : `${file.pages} pages`}</span>
              </Link>
            ) : (
              <span className={styles.fileOff}>
                <span className={styles.fileName}>{file.name}</span>
                <span className={styles.muted}>{file.status === "Failed" ? "Could not be read" : "Not ready yet"}</span>
              </span>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

function CheckPage({ campaign, file }: { campaign: Campaign; file: LibraryDocument }) {
  const check = useCheck(campaign.id, file.id);
  const [params, setParams] = useSearchParams();
  const [again, setAgain] = useState(false);
  useScreenView({ page: "adventures", recordId: file.id });
  useEffect(() => {
    showing(campaign.id, file.id);
    return () => showing(null);
  }, [campaign.id, file.id]);

  const start = (pages: Pages) => {
    setAgain(false);
    void checkDocument(campaign.id, file.id, pages);
    setParams({}, { replace: true });
  };
  const ready = file.status === "Indexed";
  const review = check?.status === "ready" ? check.review : null;
  const asking = !check || check.status === "failed" || again;
  // An address may name a finding of an earlier check; a new one may not have it.
  const open = review && (findingIn(review, params.get("finding")) ?? firstOpen(review));

  return (
    <div className={styles.view}>
      <div>
        <Link className={styles.back} to={`/c/${campaign.id}/adventures`}>
          ‹ All adventures
        </Link>
        <div className={styles.top}>
          <PageTitle className={styles.name}>{file.name.replace(/\.(pdf|docx?|md|txt)$/i, "")}</PageTitle>
          {review && (
            <button type="button" className={styles.secondary} aria-expanded={again} onClick={() => setAgain(!again)}>
              {again ? "Keep this check" : "Check again"}
            </button>
          )}
        </div>
        <p className={styles.facts}>
          <span className={styles.tag}>Uploaded file</span>
          {review && check && <span>{pagesRead(check.pages, file.pages, review.unreadable)}</span>}
        </p>
      </div>

      {check?.status === "checking" && (
        <div className={styles.checking} role="status">
          <span className={styles.spinner} aria-hidden />
          <div>
            <b>Reading the adventure from start to finish.</b>
            <p>It takes a minute or two, longer for a big book. You can use the other pages meanwhile.</p>
          </div>
        </div>
      )}
      {check?.status === "failed" && (
        <p className={styles.error} role="alert">
          The check didn’t finish. {check.error}
        </p>
      )}
      {asking && (
        <div className={styles.ask}>
          {!check && <p>Quillbert looks for places where the story contradicts itself, stops, or leaves a thread hanging, and quotes the page for each. Your file stays as it is.</p>}
          {again && <p>A new check replaces this one.</p>}
          {ready ? (
            <PageRange key={String(again)} count={file.pages} start={check?.pages ?? ALL_PAGES} label={check ? "Check again" : "Check for plot holes"} onCheck={start} />
          ) : (
            <p className={styles.muted}>{file.status === "Failed" ? "This file could not be read, so there is nothing to check." : "This file is still being read. The check is ready once it says Indexed."}</p>
          )}
        </div>
      )}

      {review && !again && (
        <>
          <div className={styles.verdict}>
            <h2>
              {review.holes.length === 0 ? "No plot holes found" : review.holes.length === 1 ? "1 plot hole found" : `${review.holes.length} plot holes found`}
              {review.hooks.length === 0 && ", and no hooks"}
            </h2>
            <p>Quillbert can be wrong. Every finding quotes your file, so you can judge it. This check is gone when you reload the page.</p>
          </div>
          <Storyline review={review} open={open} onOpen={(finding) => setParams({ finding: findingKey(finding) }, { replace: true })} />
        </>
      )}
    </div>
  );
}
