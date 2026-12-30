import { useEffect, useRef, type ReactNode } from "react";
import { HOLE_LABEL, HOOK_LABEL, placeOf, type Finding, type Hole, type Picked, type Quote, type Review } from "../model/types";
import styles from "./Adventure.module.css";
import { useInLine } from "./inLine";

type StorylineProps = {
  review: Review;
  open: Finding | null;
  onOpen: (finding: Finding) => void;
  /** What the GM ticked to use in the adventure. */
  picked: Picked;
  onPick: (picked: Picked) => void;
};

/** The check as a storyline: hooks, a numbered line of scenes with a red count where the story
 *  breaks, endings, and the open one below; on a phone it opens inside the line. */
export function Storyline({ review, open, onOpen, picked, onPick }: StorylineProps) {
  const inLine = useInLine();
  const { scenes, hooks, holes, endings, ideas } = review;
  const numbered = holes.map((hole, at) => ({ hole, at }));
  // A hole that names no scene still has to be seen, so it stands above the line.
  const loose = numbered.filter(({ hole }) => hole.scene === null || scenes.length === 0);
  const named = open?.kind === "hole" ? open.at : null;
  // A hole opens the scene it is in.
  const sceneAt = open?.kind === "scene" ? open.at : named !== null ? holes[named].scene : null;
  const toggled = (list: number[], at: number) => (list.includes(at) ? list.filter((one) => one !== at) : [...list, at]);
  const holeCards = (list: typeof numbered) => list.map(({ hole, at }) => <HoleCard key={at} hole={hole} number={at + 1} named={at === named} isPicked={picked.holes.includes(at)} onPick={() => onPick({ ...picked, holes: toggled(picked.holes, at) })} />);

  const scene = (at: number) => {
    const here = numbered.filter(({ hole }) => hole.scene === at);
    return (
      <>
        <div className={styles.found}>{here.length > 0 ? holeCards(here) : <p className={styles.source}>No plot holes found in this scene.</p>}</div>
        <FromFile quote={scenes[at].at} />
      </>
    );
  };

  return (
    <div className={styles.storyline}>
      {loose.length > 0 && (
        <section className={styles.loose} aria-label={scenes.length > 0 ? "Plot holes in the whole story" : "Plot holes"}>
          <h2 className={styles.heading}>{scenes.length > 0 ? "In the whole story" : "Plot holes, worst first"}</h2>
          {holeCards(loose)}
        </section>
      )}
      <div className={styles.line}>
        {hooks.length > 0 && (
          <Cards title="Hooks">
            {hooks.map((hook, at) => (
              <Card key={at} title={hook.title} note={hook.missing ? `Missing: ${hook.missing}` : undefined} isOpen={open?.kind === "hook" && open.at === at} onOpen={() => onOpen({ kind: "hook", at })}>
                <p>
                  {HOOK_LABEL[hook.kind]}. {hook.draw}
                </p>
                <Cited quote={hook.quote} />
              </Card>
            ))}
          </Cards>
        )}
        {scenes.length > 0 && (
          <section className={styles.scenes}>
            <h2 className={styles.heading}>Scenes</h2>
            <ol className={styles.track}>
              {scenes.map(({ title }, at) => {
                const count = holes.filter((hole) => hole.scene === at).length;
                const isOpen = at === sceneAt;
                return (
                  <li key={at} className={isOpen ? styles.sceneOpen : styles.scene}>
                    <button type="button" className={styles.sceneButton} aria-expanded={isOpen} onClick={() => onOpen({ kind: "scene", at })}>
                      <span className={styles.dot}>
                        {at + 1}
                        {count > 0 && (
                          <span className={styles.count} role="img" aria-label={count === 1 ? "1 plot hole" : `${count} plot holes`}>
                            {count}
                          </span>
                        )}
                      </span>
                      <span className={styles.sceneTitle}>{title}</span>
                    </button>
                    {inLine && isOpen && <div className={styles.inLine}>{scene(at)}</div>}
                  </li>
                );
              })}
            </ol>
          </section>
        )}
        {endings.length > 0 && (
          <Cards title="Endings">
            {endings.map((ending, at) => (
              <Card key={at} title={ending.title} isOpen={open?.kind === "ending" && open.at === at} onOpen={() => onOpen({ kind: "ending", at })}>
                <Cited quote={ending.quote} />
              </Card>
            ))}
          </Cards>
        )}
      </div>
      {!inLine && sceneAt !== null && (
        <section className={styles.open} aria-label={scenes[sceneAt].title}>
          <h2 className={styles.openTitle}>{scenes[sceneAt].title}</h2>
          <div className={styles.columns}>{scene(sceneAt)}</div>
        </section>
      )}
      {ideas.length > 0 && (
        <section className={styles.ideas}>
          <h2 className={styles.heading}>New hooks for your party</h2>
          {ideas.map((idea, at) => (
            <div key={at} className={styles.idea}>
              <b>Idea</b>
              {idea}
              <Use label="Use this hook" name={`Use hook idea ${at + 1}`} checked={picked.ideas.includes(at)} onChange={() => onPick({ ...picked, ideas: toggled(picked.ideas, at) })} />
            </div>
          ))}
        </section>
      )}
    </div>
  );
}

function Cards({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className={styles.cards}>
      <h2 className={styles.heading}>{title}</h2>
      {children}
    </section>
  );
}

/** Scrolls to what an address or Quillbert named. */
function useBringIntoView(named: boolean) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (named) ref.current?.scrollIntoView?.({ block: "nearest" });
  }, [named]);
  return ref;
}

/** A hook or an ending; open, it shows where the file says so. */
function Card({ title, note, isOpen, onOpen, children }: { title: string; note?: string; isOpen: boolean; onOpen: () => void; children: ReactNode }) {
  const ref = useBringIntoView(isOpen);
  return (
    <div ref={ref} className={isOpen ? styles.cardOpen : styles.card}>
      <button type="button" className={styles.cardButton} aria-expanded={isOpen} onClick={onOpen}>
        <b>{title}</b>
        {note}
      </button>
      {isOpen && <div className={styles.cardMore}>{children}</div>}
    </div>
  );
}

/** The label is short beside its idea; its name tells one from another. */
const Use = ({ label, name, checked, onChange }: { label: string; name: string; checked: boolean; onChange: () => void }) => (
  <label className={styles.use}>
    <input type="checkbox" aria-label={name} checked={checked} onChange={onChange} />
    {label}
  </label>
);

type HoleCardProps = { hole: Hole; number: number; named: boolean; isPicked: boolean; onPick: () => void };

function HoleCard({ hole, number, named, isPicked, onPick }: HoleCardProps) {
  const ref = useBringIntoView(named);
  return (
    <div ref={ref} className={named ? styles.holeNamed : styles.hole} role="group" aria-label={`Plot hole ${number}: ${HOLE_LABEL[hole.kind]}`}>
      <p className={styles.holeLabel}>
        <WarnGlyph />
        {number}. {HOLE_LABEL[hole.kind]}
      </p>
      <p>{hole.problem}</p>
      {hole.quotes.map((quote, at) => (
        <Cited key={at} quote={quote} />
      ))}
      {hole.idea && (
        <div className={styles.idea}>
          <b>Idea for a fix</b>
          {hole.idea}
          <Use label="Use this fix" name={`Use the fix for plot hole ${number}`} checked={isPicked} onChange={onPick} />
        </div>
      )}
    </div>
  );
}

/** The file's own words, and where they are. */
function Cited({ quote }: { quote: Quote }) {
  return (
    <figure className={styles.cited}>
      <blockquote>“{quote.text}”</blockquote>
      <figcaption className={styles.source}>{placeOf(quote)}</figcaption>
    </figure>
  );
}

/** What the file says in this scene. */
function FromFile({ quote }: { quote: Quote }) {
  return (
    <div className={styles.fromFile}>
      <p className={styles.fromFileLabel}>From your file</p>
      <div className={styles.passage}>{quote.text}</div>
      <p className={styles.source}>{placeOf(quote)}</p>
    </div>
  );
}

const WarnGlyph = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M12 4l9 16H3zM12 10v4M12 17v.1" />
  </svg>
);
