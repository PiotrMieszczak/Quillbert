import { useEffect, useState } from "react";
import { useSearchParams } from "react-router";
import { ADVENTURE_STATUS_LABEL, ALL_PAGES, checkDocument, findingIn, findingKey, firstOpen, PageRange, pagesRead, pick, showing, Storyline, NEW, useAdventures, useCheck, useUnsavedAdventures, type Adventure, type Pages } from "../../domains/adventure";
import type { Campaign } from "../../domains/campaign";
import { useDocuments, type LibraryDocument } from "../../domains/library";
import { errorMessage } from "../../domains/quests";
import { PlaceLink } from "../../lib/PlaceLink";
import { useScreenView } from "../../lib/screenView";
import { PageTitle } from "../../ui/components";
import styles from "./Adventures.module.css";
import { MakeAdventure } from "./MakeAdventure";
import { Missing } from "./Missing";
import { AdventureTabs, WrittenAdventure } from "./WrittenAdventure";
import type { PageProps } from "./page";

/** Adventures (docs/design/overview.md → Adventures): the ones written here, and uploaded ones
 *  Quillbert reads for plot hooks and plot holes. The address names the adventure and its open
 *  scene, or the file and the open finding. */
export function Adventures({ campaign, record, checking }: PageProps) {
  if (checking && record) return <Check campaign={campaign} fileId={record} />;
  if (record) return <WrittenAdventure key={record} campaign={campaign} record={record} />;
  return <Picker campaign={campaign} />;
}

function Check({ campaign, fileId }: { campaign: Campaign; fileId: string }) {
  const here = useDocuments({ campaignId: campaign.id });
  const library = useDocuments("library");
  const written = useAdventures(campaign.id);
  const file = [...(here.data ?? []), ...(library.data ?? [])].find(({ id }) => id === fileId);
  // A written adventure is checked through the document made from it (ADR-0034).
  if (file && !written.isPending) return <CheckPage key={file.id} campaign={campaign} file={file} written={written.data?.find(({ sourceId }) => sourceId === file.id)} />;
  if (!file && here.data && library.data) return <Missing what="file" list="adventures" label="Adventures" />;
  return <p className={styles.muted}>Opening the file…</p>;
}

type Shelf = ReturnType<typeof useDocuments>;

function Picker({ campaign }: { campaign: Campaign }) {
  useScreenView({ page: "adventures" });
  const adventures = useAdventures(campaign.id);
  const unsaved = useUnsavedAdventures(campaign.id);
  const written = adventures.data ?? [];
  return (
    <div className={styles.view}>
      <header className={styles.top}>
        <PageTitle className={styles.name}>Adventures</PageTitle>
        <PlaceLink className={styles.primary} to="adventures/new">
          New adventure
        </PlaceLink>
      </header>
      <section className={styles.shelf}>
        {adventures.isPending && (
          <p className={styles.muted} role="status">
            Loading your adventures…
          </p>
        )}
        {adventures.isError && (
          <p className={styles.error} role="alert">
            Couldn’t load your adventures: {errorMessage(adventures.error)}{" "}
            <button type="button" className={styles.quiet} onClick={() => void adventures.refetch()}>
              Try again
            </button>
          </p>
        )}
        {adventures.data && written.length === 0 && !unsaved.includes(NEW) && <p className={styles.sub}>Write your first adventure scene by scene, from a starting layout or from nothing. Quillbert can help you fill it in.</p>}
        <ul>
          {unsaved.includes(NEW) && (
            <li>
              <PlaceLink className={styles.file} to="adventures/new">
                <span className={styles.fileName}>New adventure</span>
                <span className={styles.unsaved}>Not saved yet</span>
              </PlaceLink>
            </li>
          )}
          {written.map((adventure) => (
            <li key={adventure.id}>
              <PlaceLink className={styles.file} to={`adventures/${adventure.id}`}>
                <span className={styles.fileName}>
                  <span className={styles.adventureName}>{adventure.title}</span>
                  {adventure.premise && <span className={styles.about}>{adventure.premise}</span>}
                </span>
                <span className={styles.muted}>
                  {unsaved.includes(adventure.id) && <span className={styles.unsaved}>Not saved yet · </span>}
                  {ADVENTURE_STATUS_LABEL[adventure.status]} · {adventure.scenes.length === 1 ? "1 scene" : `${adventure.scenes.length} scenes`}
                </span>
              </PlaceLink>
            </li>
          ))}
        </ul>
      </section>
      <Uploads campaign={campaign} hidden={new Set(written.map(({ sourceId }) => sourceId))} ready={!adventures.isPending} />
    </div>
  );
}

/** Uploaded files to check. The documents made from written adventures stay out: those are
 *  checked from their own page. */
function Uploads({ campaign, hidden, ready }: { campaign: Campaign; hidden: Set<string | null>; ready: boolean }) {
  const here = useDocuments({ campaignId: campaign.id });
  const library = useDocuments("library");
  const both: Shelf[] = [here, library];
  const filesOf = (shelf: Shelf) => (ready ? (shelf.data ?? []).filter(({ id, isNote }) => !isNote && !hidden.has(id)) : []);
  const failed = both.find((shelf) => shelf.isError);
  const loading = !ready || both.some((shelf) => shelf.isPending);
  const empty = !loading && !failed && both.every((shelf) => filesOf(shelf).length === 0);
  return (
    <section className={styles.uploads} aria-labelledby="uploads">
      <div>
        <h2 id="uploads" className={styles.part}>
          Check an uploaded adventure
        </h2>
        <p className={styles.sub}>Quillbert reads all of it and shows its hooks, its plot holes and ideas to fix them.</p>
      </div>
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
      {empty && (
        <div className={styles.empty}>
          <p>Nothing uploaded yet. Add an adventure on the Documents page, then check it here.</p>
          <PlaceLink className={styles.primary} to="documents">
            Go to Documents
          </PlaceLink>
        </div>
      )}
      <FileList title="This campaign" files={filesOf(here)} />
      <FileList title="My library" files={filesOf(library)} />
    </section>
  );
}

function FileList({ title, files }: { title: string; files: LibraryDocument[] }) {
  if (files.length === 0) return null;
  return (
    <section className={styles.shelf}>
      <h3>{title}</h3>
      <ul>
        {files.map((file) => (
          <li key={file.id}>
            {file.status === "Indexed" ? (
              <PlaceLink className={styles.file} to={`adventures/check/${file.id}`}>
                <span className={styles.fileName}>{file.name}</span>
                <span className={styles.muted}>{file.pages === null ? file.kind : file.pages === 1 ? "1 page" : `${file.pages} pages`}</span>
              </PlaceLink>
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

function CheckPage({ campaign, file, written }: { campaign: Campaign; file: LibraryDocument; written?: Adventure }) {
  const check = useCheck(campaign.id, file.id);
  const [params, setParams] = useSearchParams();
  const [again, setAgain] = useState(false);
  useScreenView({ page: "adventures", recordId: file.id, checking: true });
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
  const done = check?.status === "ready" ? check : null;
  const review = done?.review ?? null;
  const asking = !check || check.status === "failed" || again;
  // An address may name a finding of an earlier check; a new one may not have it.
  const open = review && (findingIn(review, params.get("finding")) ?? firstOpen(review));

  return (
    <div className={styles.view}>
      <div>
        <PlaceLink className={styles.back} to="adventures">
          ‹ All adventures
        </PlaceLink>
        <div className={styles.top}>
          <PageTitle className={styles.name}>{written?.title ?? file.name.replace(/\.(pdf|docx?|md|txt)$/i, "")}</PageTitle>
          {review && (
            <button type="button" className={styles.secondary} aria-expanded={again} onClick={() => setAgain(!again)}>
              {again ? "Keep this check" : "Check again"}
            </button>
          )}
        </div>
        <p className={styles.facts}>
          {!written && <span className={styles.tag}>Uploaded file</span>}
          {review && check && <span>{pagesRead(check.pages, file.pages, review.unreadable)}</span>}
        </p>
        {written && <AdventureTabs campaignId={campaign.id} adventure={written} open="check" />}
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
          {!check && <p>Quillbert looks for places where the story contradicts itself, stops, or leaves a thread hanging, and quotes the page for each. {written ? "It reads what you saved, without your GM notes." : "Your file stays as it is."}</p>}
          {again && <p>A new check replaces this one.</p>}
          {ready ? (
            <PageRange key={String(again)} count={file.pages} start={check?.pages ?? ALL_PAGES} label={check ? "Check again" : "Check for plot holes"} onCheck={start} />
          ) : (
            <p className={styles.muted}>{file.status === "Failed" ? "This file could not be read, so there is nothing to check." : "This file is still being read. The check is ready once it says Indexed."}</p>
          )}
        </div>
      )}

      {done && review && !again && (
        <>
          <div className={styles.verdict}>
            <h2>
              {review.holes.length === 0 ? "No plot holes found" : review.holes.length === 1 ? "1 plot hole found" : `${review.holes.length} plot holes found`}
              {review.hooks.length === 0 && ", and no hooks"}
            </h2>
            <p>Quillbert can be wrong. Every finding quotes your file, so you can judge it. This check is gone when you reload the page.</p>
          </div>
          <Storyline review={review} open={open} onOpen={(finding) => setParams({ finding: findingKey(finding) }, { replace: true })} picked={done.picked} onPick={(picked) => pick(campaign.id, file.id, picked)} />
          {(written || review.scenes.length > 0) && <MakeAdventure campaign={campaign} documentId={file.id} written={written ?? null} picked={done.picked} making={done.making} />}
        </>
      )}
    </div>
  );
}
