import { useState } from "react";
import { PlaceLink } from "../../../lib/PlaceLink";
import { errorMessage } from "../../quests";
import { useAdventures, useSaveAdventure } from "../api/adventures";
import { NEW, useDesk } from "../model/desk";
import { dropAdventureFromChat, openAdventureOnPage, recordAdventureCreated, resolveAdventure, useAdventureInbox, type MissingName } from "../model/draftFromChat";
import { HOOK_LABEL } from "../model/types";
import { sceneName } from "../model/written";
import styles from "./AdventureDraftCard.module.css";
import { OnlyForYou } from "./Boxes";

type Known = { id: string; name: string };
type AdventureDraftCardProps = {
  campaignId: string;
  /** Where the draft came from: the reply and its tool call. */
  origin: string;
  /** What the campaign has, which the draft's names are matched to. */
  records: { characters: Known[]; factions: Known[]; regions: Known[] } | "loading" | "failed";
  /** Shows the form, where the opened draft is. */
  onShowForm: () => void;
  /** The GM follows a link out of the chat. */
  onLeave: () => void;
  /** Sends a message to Quillbert; absent while a reply is running. */
  onAsk?: (content: string) => void;
};

const NONE = { characters: [], factions: [], regions: [] };
const count = (many: number, one: string) => `${many} ${one}${many === 1 ? "" : "s"}`;

/** A whole adventure Quillbert drafted, under the reply that drafted it (ADR-0055). Each part shows
 *  its source or an Idea mark. Nothing is saved until the GM clicks Create, the ordinary create call
 *  (BND-007); "Edit on page" opens it as the page's new adventure. */
export function AdventureDraftCard({ campaignId, origin, records, onShowForm, onLeave, onAsk }: AdventureDraftCardProps) {
  const drafted = useAdventureInbox((state) => state.chat[origin]);
  const createdId = useAdventureInbox((state) => state.created[origin]);
  const adventures = useAdventures(campaignId).data ?? [];
  const onPage = useDesk(campaignId, NEW)?.origin === origin;
  const save = useSaveAdventure(campaignId);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (createdId || !drafted || drafted.campaignId !== campaignId) {
    const saved = adventures.find(({ id }) => id === createdId);
    if (!saved) return null;
    return (
      <article className={styles.card} aria-label={`Created ${saved.title}`}>
        <p className={styles.state}>✓ Created adventure</p>
        <h3 className={styles.name}>{saved.title}</h3>
        <p className={styles.facts}>{[count(saved.hooks.length, "hook"), count(saved.scenes.length, "scene")].join(" · ")}</p>
        <div className={styles.actions}>
          <PlaceLink to={`adventures/${saved.id}`} className={styles.secondary} onClick={onLeave}>
            Open {saved.title}
          </PlaceLink>
        </div>
      </article>
    );
  }

  const ready = typeof records === "object";
  const known = ready ? records : NONE;
  const { draft, missing } = resolveAdventure(drafted, known);
  const cast = [...draft.characters.map((one) => ({ ...one, among: known.characters })), ...draft.factions.map((one) => ({ ...one, among: known.factions }))];
  const create = async () => {
    setSaving(true);
    setError(null);
    try {
      recordAdventureCreated(origin, (await save(null, draft)).id);
    } catch (failure) {
      setError(`${draft.title} was not created. ${errorMessage(failure)}`);
      setSaving(false);
    }
  };
  const edit = () => {
    if (!onPage && !openAdventureOnPage(campaignId, origin, draft, drafted.sources)) return setError("Save or discard the new adventure you’re writing first.");
    setError(null);
    onShowForm();
  };
  const mark = (key: string) => <Mark names={drafted.sources[key]} />;
  const secrets = [
    { key: "background", title: "what is really going on", text: draft.background },
    { key: "timeline", title: "if nobody steps in", text: draft.timeline },
  ].filter(({ text }) => text);

  return (
    <article className={styles.card} aria-label={`Draft of ${draft.title}`}>
      <p className={styles.state}>Draft adventure · not saved</p>
      <div>
        <h3 className={styles.name}>{draft.title}</h3>
        <p className={styles.facts}>
          {[count(draft.scenes.length, "scene"), draft.levelRange && `levels ${draft.levelRange}`, drafted.place].filter(Boolean).join(" · ")} <Mark />
        </p>
      </div>
      {draft.premise && (
        <p className={styles.text}>
          {draft.premise} {mark("premise")}
        </p>
      )}
      {secrets.map(({ key, title, text }) => (
        <OnlyForYou key={key} title={title}>
          <p className={styles.text}>
            {text} {mark(key)}
          </p>
        </OnlyForYou>
      ))}
      {draft.hooks.length > 0 && (
        <section className={styles.part}>
          <h4 className={styles.heading}>Hooks</h4>
          <ul className={styles.list}>
            {draft.hooks.map((hook) => (
              <li key={hook.id}>
                <p className={styles.text}>{hook.text}</p>
                <p className={styles.note}>
                  {[drafted.hookFor[hook.id] && `For ${drafted.hookFor[hook.id]}`, HOOK_LABEL[hook.kind], hook.motivation].filter(Boolean).join(" · ")} {mark(`${hook.id}.hook`)}
                </p>
              </li>
            ))}
          </ul>
        </section>
      )}
      <section className={styles.part}>
        <h4 className={styles.heading}>Scenes</h4>
        <ol className={styles.scenes}>
          {draft.scenes.map((scene, at) => (
            <li key={scene.id}>
              <p className={styles.scene}>{sceneName(scene, at)}</p>
              <p className={styles.text}>{scene.summary}</p>
              <p className={styles.note}>
                {[scene.purpose, drafted.scenePlaces[scene.id], scene.isOptional && "Can be skipped"].filter(Boolean).join(" · ")} {mark(scene.id)}
              </p>
            </li>
          ))}
        </ol>
      </section>
      {draft.endings.length > 0 && (
        <section className={styles.part}>
          <h4 className={styles.heading}>
            Endings <Mark />
          </h4>
          <ul className={styles.list}>
            {draft.endings.map((ending) => (
              <li key={ending} className={styles.text}>
                {ending}
              </li>
            ))}
          </ul>
        </section>
      )}
      {cast.length > 0 && (
        <section className={styles.part}>
          <h4 className={styles.heading}>From your campaign</h4>
          <ul className={styles.names}>
            {cast.map(({ id, role, among }) => {
              const name = among.find((one) => one.id === id)!.name;
              return (
                <li key={`${name}/${id}`} className={styles.text}>
                  <strong>{name}</strong>
                  {role && `, ${role}`}
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {ready && missing.length > 0 && <NotThereYet missing={missing} title={draft.title} onAsk={onAsk} onLeave={onLeave} />}
      {records === "failed" && (
        <p className={styles.error} role="alert">
          Couldn’t load your people and places, so the names can’t be linked. Reload the page to create this.
        </p>
      )}
      {onPage && <p className={styles.note}>It is open on the Adventures page. Create it there.</p>}
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
      <div className={styles.actions}>
        {!onPage && (
          <button type="button" className={styles.primary} onClick={() => void create()} disabled={saving || !ready}>
            {saving ? "Creating…" : `Create ${draft.title}`}
          </button>
        )}
        <button type="button" className={styles.secondary} onClick={edit} disabled={saving || !ready}>
          {onPage ? "Go to the page" : "Edit on page"}
        </button>
        {!onPage && (
          <button type="button" className={styles.secondary} onClick={() => dropAdventureFromChat(origin)} disabled={saving}>
            Discard
          </button>
        )}
      </div>
    </article>
  );
}

/** Where a part came from, or that it is an idea and not in the GM's material (ADR-0026). */
const Mark = ({ names = [] }: { names?: string[] }) => (names.length ? <span className={styles.from}>From {names.join(" · ")}</span> : <span className={styles.idea}>✦ Idea</span>);

const WHAT = { character: "NPC", region: "place" } as const;

/** Names the campaign does not have, each with the way to add it. Its own draft card is asked for
 *  in the chat, in words that carry the language the adventure is in. */
function NotThereYet({ missing, title, onAsk, onLeave }: { missing: MissingName[]; title: string; onAsk?: (content: string) => void; onLeave: () => void }) {
  return (
    <section className={styles.part}>
      <h4 className={styles.heading}>Not in the campaign yet</h4>
      <ul className={styles.names}>
        {missing.map(({ type, name, role, twice }) => (
          <li key={`${type}/${name}`} className={styles.missing}>
            <span className={styles.text}>
              <strong>{name}</strong>
              {role && `, ${role}`}
              {twice && ". Two records have this name, so pick one on the page."}
            </span>
            {twice ? null : type === "faction" ? (
              <PlaceLink to="factions/new" className={styles.secondary} onClick={onLeave} aria-label={`Add the faction ${name}`}>
                Add faction
              </PlaceLink>
            ) : (
              <button
                type="button"
                className={styles.secondary}
                disabled={!onAsk}
                aria-label={`Draft the ${WHAT[type]} ${name}`}
                onClick={() => onAsk?.(`Draft the ${WHAT[type]} “${name}”${role ? ` (${role})` : ""} for my adventure “${title}”. Write it in the language of that title.`)}
              >
                Draft {WHAT[type]}
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
