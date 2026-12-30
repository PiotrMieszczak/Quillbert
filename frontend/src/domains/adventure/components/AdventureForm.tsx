import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Combobox } from "../../../ui/components";
import type { FieldNotes } from "../model/rewrite";
import { HOOK_LABEL, type HookKind } from "../model/types";
import { ADVENTURE_STATUSES, ADVENTURE_STATUS_LABEL, HOOK_KINDS, moved, MOST, newHook, sceneName, type AdventureDraft, type AdventureStatus, type Involved, type WrittenHook, type WrittenScene } from "../model/written";
import styles from "./Adventure.module.css";
import type { Named, Records } from "./AdventureStory";
import { OnlyForYou, ReadAloud } from "./Boxes";
import { useInLine } from "./inLine";
import { SceneTrack } from "./SceneTrack";
import written from "./Written.module.css";

type AdventureFormProps = {
  draft: AdventureDraft;
  /** What Quillbert filled in and the GM has not touched: "premise", "12.summary". */
  ideas: string[];
  /** Where a field's text is from, and how it read before a fix. */
  notes: FieldNotes;
  records: Records;
  busy: boolean;
  openId: string | null;
  onOpen: (sceneId: string) => void;
  /** `touched` names the one thing that changed, so it stops being an idea. */
  onWrite: (draft: AdventureDraft, touched?: string) => void;
  onAddScene: () => void;
  onRemoveScene: (sceneId: string) => void;
};

/** The same page as the one the GM reads, every part of it a field. Nothing saves by itself. */
export function AdventureForm({ draft, ideas, notes, records, busy, openId, onOpen, onWrite, onAddScene, onRemoveScene }: AdventureFormProps) {
  const inLine = useInLine();
  const ids = { title: useId(), status: useId(), levels: useId(), where: useId(), premise: useId(), background: useId(), timeline: useId(), notes: useId() };
  const set = <K extends keyof AdventureDraft>(key: K, value: AdventureDraft[K], touched: string = key) => onWrite({ ...draft, [key]: value }, touched);
  const idea = (key: string) => ideas.includes(key);
  const at = draft.scenes.findIndex(({ id }) => id === openId);
  const scene = draft.scenes[at];
  const setScene = <K extends keyof WrittenScene>(key: K, value: WrittenScene[K]) => set("scenes", draft.scenes.with(at, { ...scene, [key]: value }), `${scene.id}.${key}`);
  const setHook = (index: number, changes: Partial<WrittenHook>) => set("hooks", draft.hooks.with(index, { ...draft.hooks[index], ...changes }), `${draft.hooks[index].id}.hook`);
  const withIdeas = new Set(ideas.map((key) => key.split(".")[0]));

  const open = scene && (
    <SceneFields
      key={scene.id}
      scene={scene}
      at={at}
      count={draft.scenes.length}
      idea={(key) => idea(`${scene.id}.${key}`)}
      note={(key) => notes[`${scene.id}.${key}`]}
      places={records.regions}
      onSet={setScene}
      onMove={(by) => set("scenes", moved(draft.scenes, at, by), "sceneOrder")}
      onRemove={() => onRemoveScene(scene.id)}
    />
  );

  return (
    <fieldset className={`${styles.storyline} ${written.form}`} disabled={busy}>
      <legend className={written.srOnly}>Adventure</legend>
      <div className={written.formHead}>
        <label className={written.srOnly} htmlFor={ids.title}>
          Title
        </label>
        <textarea id={ids.title} className={idea("title") ? `${written.titleField} ${written.ideaField}` : written.titleField} rows={1} maxLength={MOST.short} value={draft.title} placeholder="Name this adventure" onChange={(event) => set("title", event.target.value.replace(/\n/g, " "))} />
        <From note={notes.title} />
        <div className={written.facts}>
          <Field label="Status" htmlFor={ids.status} idea={idea("status")}>
            <select id={ids.status} className={written.input} value={draft.status} onChange={(event) => set("status", event.target.value as AdventureStatus)}>
              {ADVENTURE_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {ADVENTURE_STATUS_LABEL[status]}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Levels" htmlFor={ids.levels} idea={idea("levelRange")} note={notes.levelRange}>
            <input id={ids.levels} className={written.input} maxLength={MOST.levels} value={draft.levelRange} placeholder="4 to 6" onChange={(event) => set("levelRange", event.target.value)} />
          </Field>
          <Field label="Where" htmlFor={ids.where} idea={idea("place")} note={notes.place}>
            <Combobox id={ids.where} value={draft.regionId ?? ""} emptyLabel="No place" options={optionsOf(records.regions)} onChange={(id) => set("regionId", id || null, "place")} />
          </Field>
        </div>
      </div>
      <Field label="Premise" htmlFor={ids.premise} idea={idea("premise")} note={notes.premise}>
        <textarea id={ids.premise} className={written.area} rows={2} maxLength={MOST.story} value={draft.premise} placeholder="The adventure in two or three sentences" onChange={(event) => set("premise", event.target.value)} />
      </Field>

      <section className={written.cards}>
        <h2 className={styles.heading}>Hooks</h2>
        {draft.hooks.length > 0 && (
          <ul className={written.grid}>
            {draft.hooks.map((hook, index) => (
              <li key={hook.id} className={idea(`${hook.id}.hook`) ? `${written.cardField} ${written.ideaField}` : written.cardField}>
                {idea(`${hook.id}.hook`) && <IdeaWord />}
                <textarea className={written.area} rows={2} maxLength={MOST.long} aria-label={`Hook ${index + 1}`} value={hook.text} placeholder="What pulls the party in" onChange={(event) => setHook(index, { text: event.target.value })} />
                <From note={notes[`${hook.id}.hook`]} />
                <div className={written.pair}>
                  <select className={written.input} aria-label={`Kind of hook ${index + 1}`} value={hook.kind} onChange={(event) => setHook(index, { kind: event.target.value as HookKind })}>
                    {HOOK_KINDS.map((kind) => (
                      <option key={kind} value={kind}>
                        {HOOK_LABEL[kind]}
                      </option>
                    ))}
                  </select>
                  <input className={written.input} aria-label={`What hook ${index + 1} plays on`} maxLength={MOST.short} value={hook.motivation} placeholder="Duty, greed…" onChange={(event) => setHook(index, { motivation: event.target.value })} />
                </div>
                <div className={written.row}>
                  <label className={written.check}>
                    <input type="checkbox" checked={hook.isProactive} onChange={(event) => setHook(index, { isProactive: event.target.checked })} />
                    Comes to the party
                  </label>
                  <button type="button" className={written.quiet} aria-label={`Remove hook ${index + 1}`} onClick={() => set("hooks", draft.hooks.toSpliced(index, 1))}>
                    Remove
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
        {draft.hooks.length < MOST.hooks && (
          <button type="button" className={written.add} onClick={() => set("hooks", [...draft.hooks, newHook()])}>
            Add hook
          </button>
        )}
      </section>

      <section className={styles.scenes}>
        <h2 className={styles.heading}>Scenes</h2>
        {draft.scenes.length > 0 && <SceneTrack scenes={draft.scenes} openId={openId} onOpen={onOpen} ideas={withIdeas} inside={inLine ? open : undefined} />}
        {draft.scenes.length < MOST.scenes && (
          <button type="button" className={written.add} onClick={onAddScene}>
            {scene && at < draft.scenes.length - 1 ? `Add scene after ${at + 1}` : "Add scene"}
          </button>
        )}
      </section>
      {!inLine && open && (
        <section className={styles.open} aria-label={sceneName(scene, at)}>
          {open}
        </section>
      )}

      <section className={written.cards}>
        <h2 className={styles.heading}>
          Endings {idea("endings") && <IdeaWord />} <From note={notes.endings} />
        </h2>
        {draft.endings.length > 0 && (
          <ul className={written.grid}>
            {draft.endings.map((ending, index) => (
              <li key={index} className={idea("endings") ? `${written.cardField} ${written.ideaField}` : written.cardField}>
                <textarea className={written.area} rows={2} maxLength={MOST.long} aria-label={`Ending ${index + 1}`} value={ending} placeholder="One way it can end" onChange={(event) => set("endings", draft.endings.with(index, event.target.value))} />
                <button type="button" className={written.quiet} aria-label={`Remove ending ${index + 1}`} onClick={() => set("endings", draft.endings.toSpliced(index, 1))}>
                  Remove
                </button>
              </li>
            ))}
          </ul>
        )}
        {draft.endings.length < MOST.endings && (
          <button type="button" className={written.add} onClick={() => set("endings", [...draft.endings, ""])}>
            Add ending
          </button>
        )}
      </section>

      <section className={written.cards}>
        <h2 className={styles.heading}>Who is in it</h2>
        <div className={written.cast}>
          <Cast kind="character" label="Add a character" involved={draft.characters} among={records.characters} idea={idea} notes={notes} onChange={(next, id) => set("characters", next, `character.${id}`)} />
          <Cast kind="faction" label="Add a faction" involved={draft.factions} among={records.factions} idea={idea} notes={notes} onChange={(next, id) => set("factions", next, `faction.${id}`)} />
        </div>
      </section>

      <div className={written.secrets}>
        <OnlyForYou title="what is really going on" htmlFor={ids.background} note="Quillbert reads it to help you.">
          <Marked idea={idea("background")} note={notes.background}>
            <textarea id={ids.background} className={written.secretArea} rows={3} maxLength={MOST.story} value={draft.background} placeholder="The truth the party has to find out" onChange={(event) => set("background", event.target.value)} />
          </Marked>
        </OnlyForYou>
        <OnlyForYou title="if nobody steps in" htmlFor={ids.timeline} note="Quillbert reads it to help you.">
          <Marked idea={idea("timeline")} note={notes.timeline}>
            <textarea id={ids.timeline} className={written.secretArea} rows={3} maxLength={MOST.story} value={draft.timeline} placeholder="What happens, step by step, while the party does nothing" onChange={(event) => set("timeline", event.target.value)} />
          </Marked>
        </OnlyForYou>
        <OnlyForYou title="notes" htmlFor={ids.notes} note="Quillbert never reads these.">
          <textarea id={ids.notes} className={written.secretArea} rows={3} maxLength={MOST.story} value={draft.notes} placeholder="Reminders for yourself" onChange={(event) => set("notes", event.target.value)} />
        </OnlyForYou>
      </div>
    </fieldset>
  );
}

const optionsOf = (records: Named[]) => records.map(({ id, name }) => ({ value: id, label: name }));
const IdeaWord = () => <span className={written.ideaWord}>Idea</span>;

type Note = FieldNotes[string];
const From = ({ note }: { note?: Note }) => (note?.from ? <span className={written.cardNote}>{note.from}</span> : null);

/** Dashed gold and the word around what Quillbert filled in, until the GM saves or rewrites it. A
 *  picked fix shows how the text read before; what came from the GM's file says so. */
const Marked = ({ idea, note, children }: { idea: boolean; note?: Note; children: ReactNode }) => (
  <div className={idea ? `${written.marked} ${written.ideaField}` : written.marked}>
    {idea && <IdeaWord />}
    {children}
    <From note={note} />
    {note?.before && (
      <details className={written.before} open>
        <summary>Before the fix</summary>
        <p className={written.prose}>{note.before}</p>
      </details>
    )}
  </div>
);

const Field = ({ label, htmlFor, idea, note, children }: { label: string; htmlFor: string; idea: boolean; note?: Note; children: ReactNode }) => (
  <div className={written.field}>
    <label className={written.label} htmlFor={htmlFor}>
      {label}
    </label>
    <Marked idea={idea} note={note}>{children}</Marked>
  </div>
);

type SceneFieldsProps = {
  scene: WrittenScene;
  at: number;
  count: number;
  idea: (key: keyof WrittenScene) => boolean;
  note: (key: keyof WrittenScene) => Note | undefined;
  places: Named[];
  onSet: <K extends keyof WrittenScene>(key: K, value: WrittenScene[K]) => void;
  onMove: (by: number) => void;
  onRemove: () => void;
};

function SceneFields({ scene, at, count, idea, note, places, onSet, onMove, onRemove }: SceneFieldsProps) {
  const ids = { title: useId(), purpose: useId(), where: useId(), summary: useId(), aloud: useId(), notes: useId() };
  const [asking, setAsking] = useState(false);
  // What Quillbert filled in is what the GM came to see, and it is far down the page.
  const top = useRef<HTMLDivElement>(null);
  const filled = (Object.keys(scene) as (keyof WrittenScene)[]).some(idea);
  useEffect(() => {
    if (filled) top.current?.scrollIntoView?.({ block: "start" });
  }, [filled]);
  const hasText = Boolean(scene.title.trim() || scene.summary.trim() || scene.readAloud.trim() || scene.gmNotes.trim());
  return (
    <div ref={top} className={`${written.scene} ${written.sceneForm}`}>
      <div className={written.row}>
        <h3 className={written.sceneNumber}>Scene {at + 1}</h3>
        <span className={written.actions}>
          <button type="button" className={written.small} disabled={at === 0} onClick={() => onMove(-1)}>
            Move earlier
          </button>
          <button type="button" className={written.small} disabled={at === count - 1} onClick={() => onMove(1)}>
            Move later
          </button>
          {asking ? (
            <span className={written.actions} role="group" aria-label="Remove this scene?">
              <span className={written.muted}>Remove it with its text?</span>
              <button type="button" className={written.small} autoFocus onClick={() => setAsking(false)}>
                Keep
              </button>
              <button type="button" className={written.danger} onClick={onRemove}>
                Remove
              </button>
            </span>
          ) : (
            <button type="button" className={written.small} onClick={() => (hasText ? setAsking(true) : onRemove())}>
              Remove scene
            </button>
          )}
        </span>
      </div>
      <div className={written.sceneFacts}>
        <Field label="Scene title" htmlFor={ids.title} idea={idea("title")} note={note("title")}>
          <input id={ids.title} className={written.input} maxLength={MOST.short} value={scene.title} placeholder={sceneName(scene, at)} onChange={(event) => onSet("title", event.target.value)} />
        </Field>
        <Field label="Beat" htmlFor={ids.purpose} idea={idea("purpose")} note={note("purpose")}>
          <input id={ids.purpose} className={written.input} maxLength={MOST.short} value={scene.purpose} placeholder="Setback" onChange={(event) => onSet("purpose", event.target.value)} />
        </Field>
        <Field label="Scene place" htmlFor={ids.where} idea={idea("regionId")} note={note("regionId")}>
          <Combobox id={ids.where} value={scene.regionId ?? ""} emptyLabel="No place" options={optionsOf(places)} onChange={(id) => onSet("regionId", id || null)} />
        </Field>
      </div>
      <Field label="What happens" htmlFor={ids.summary} idea={idea("summary")} note={note("summary")}>
        <textarea id={ids.summary} className={written.area} rows={2} maxLength={MOST.long} value={scene.summary} placeholder="In one to three sentences" onChange={(event) => onSet("summary", event.target.value)} />
      </Field>
      <ReadAloud htmlFor={ids.aloud}>
        <Marked idea={idea("readAloud")} note={note("readAloud")}>
          <textarea id={ids.aloud} className={written.aloudArea} rows={3} maxLength={MOST.story} value={scene.readAloud} placeholder="What the party sees and hears" onChange={(event) => onSet("readAloud", event.target.value)} />
        </Marked>
      </ReadAloud>
      <OnlyForYou htmlFor={ids.notes} note="Quillbert never reads these.">
        <Marked idea={idea("gmNotes")} note={note("gmNotes")}>
          <textarea id={ids.notes} className={written.secretArea} rows={3} maxLength={MOST.story} value={scene.gmNotes} placeholder="Secrets, checks, what can go wrong" onChange={(event) => onSet("gmNotes", event.target.value)} />
        </Marked>
      </OnlyForYou>
      <label className={written.check}>
        <input type="checkbox" checked={scene.isOptional} onChange={(event) => onSet("isOptional", event.target.checked)} />
        Can be skipped if time runs short
      </label>
    </div>
  );
}

type CastProps = {
  kind: "character" | "faction";
  label: string;
  involved: Involved[];
  among: Named[];
  idea: (key: string) => boolean;
  notes: FieldNotes;
  onChange: (next: Involved[], id: string) => void;
};

function Cast({ kind, label, involved, among, idea, notes, onChange }: CastProps) {
  // One deleted since still shows, so the GM can take it out: the server refuses to save it.
  const rows = involved.map((one, index) => ({ ...one, index, name: among.find(({ id }) => id === one.id)?.name ?? "Not found any more" }));
  const free = among.filter(({ id }) => !involved.some((one) => one.id === id));
  return (
    <div className={written.castList}>
      {rows.map(({ id, name, role, index }) => (
        <div key={id} className={idea(`${kind}.${id}`) ? `${written.member} ${written.ideaField}` : written.member}>
          <span className={written.memberName}>
            {name} {idea(`${kind}.${id}`) && <IdeaWord />} <From note={notes[`${kind}.${id}`]} />
          </span>
          <input className={written.input} aria-label={`${name}’s part`} maxLength={MOST.short} value={role} placeholder="Their part in it" onChange={(event) => onChange(involved.with(index, { id, role: event.target.value }), id)} />
          <button type="button" className={written.quiet} aria-label={`Take ${name} out`} onClick={() => onChange(involved.toSpliced(index, 1), id)}>
            Remove
          </button>
        </div>
      ))}
      {free.length > 0 && involved.length < MOST.involved && <Combobox key={involved.length} aria-label={label} value="" placeholder={label} options={optionsOf(free)} onChange={(id) => onChange([...involved, { id, role: "" }], id)} />}
    </div>
  );
}
