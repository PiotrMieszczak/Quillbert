import type { ReactNode } from "react";
import { PlaceLink } from "../../../lib/PlaceLink";
import { HOOK_LABEL } from "../model/types";
import { sceneName, type Adventure, type Involved, type WrittenScene } from "../model/written";
import styles from "./Adventure.module.css";
import { OnlyForYou, ReadAloud } from "./Boxes";
import { useInLine } from "./inLine";
import { SceneTrack } from "./SceneTrack";
import written from "./Written.module.css";

/** A record an adventure can point to, with the page it lives on: "npcs/12". */
export type Named = { id: string; name: string; to: string };
export type Records = { characters: Named[]; factions: Named[]; regions: Named[] };

type AdventureStoryProps = {
  adventure: Adventure;
  records: Records;
  quests: Named[];
  openId: string | null;
  onOpen: (sceneId: string) => void;
};

/** A saved adventure, to read at the table: hooks, the line of scenes, endings, then the open
 *  scene (docs/design/overview.md → Adventures). */
export function AdventureStory({ adventure, records, quests, openId, onOpen }: AdventureStoryProps) {
  const inLine = useInLine();
  const { hooks, scenes, endings } = adventure;
  const at = scenes.findIndex(({ id }) => id === openId);
  const scene = scenes[at];
  const open = scene && <SceneText scene={scene} records={records} />;
  const cast = [...linked(adventure.characters, records.characters), ...linked(adventure.factions, records.factions)];
  return (
    <div className={styles.storyline}>
      {adventure.premise && <p className={written.premise}>{adventure.premise}</p>}
      <div className={written.line}>
        {hooks.length > 0 && (
          <section className={written.cards}>
            <h2 className={styles.heading}>Hooks</h2>
            <ul className={written.grid}>
              {hooks.map((hook) => (
                <li key={hook.id} className={written.card}>
                  <span className={written.prose}>{hook.text}</span>
                  <span className={written.cardNote}>{[HOOK_LABEL[hook.kind], hook.motivation, hook.isProactive ? "Comes to the party" : "Must be found"].filter(Boolean).join(" · ")}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
        <section className={styles.scenes}>
          <h2 className={styles.heading}>Scenes</h2>
          {scenes.length > 0 ? <SceneTrack scenes={scenes} openId={openId} onOpen={onOpen} inside={inLine ? open : undefined} /> : <p className={written.muted}>No scenes yet. Add scene puts the first one on the line.</p>}
        </section>
        {endings.length > 0 && (
          <section className={written.cards}>
            <h2 className={styles.heading}>Endings</h2>
            <ul className={written.grid}>
              {endings.map((ending, index) => (
                <li key={index} className={written.card}>
                  <span className={written.prose}>{ending}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
      {!inLine && open && (
        <section className={styles.open} aria-label={sceneName(scene, at)}>
          <h2 className={styles.openTitle}>{sceneName(scene, at)}</h2>
          {open}
        </section>
      )}
      {(cast.length > 0 || quests.length > 0) && (
        <section className={written.about}>
          {cast.length > 0 && <Tags title="Who is in it" items={cast} />}
          {quests.length > 0 && <Tags title="Quests" items={quests.map((quest) => ({ ...quest, role: "" }))} />}
        </section>
      )}
      <div className={written.secrets}>
        <Secret title="what is really going on" text={adventure.background} />
        <Secret title="if nobody steps in" text={adventure.timeline} />
        <Secret title="notes" text={adventure.notes} />
      </div>
    </div>
  );
}

const Secret = ({ title, text }: { title: string; text: string }) =>
  text && (
    <OnlyForYou title={title}>
      <p className={written.prose}>{text}</p>
    </OnlyForYou>
  );

/** Records that were deleted since are left out. */
const linked = (involved: Involved[], among: Named[]) => involved.flatMap(({ id, role }) => among.filter((record) => record.id === id).map((record) => ({ ...record, role })));

function Tags({ title, items }: { title: string; items: (Named & { role: string })[] }): ReactNode {
  return (
    <div>
      <h2 className={styles.heading}>{title}</h2>
      <ul className={written.tags}>
        {items.map(({ to, name, role }) => (
          <li key={to}>
            <PlaceLink to={to} className={written.tag}>
              {name}
              {role && <span>{role}</span>}
            </PlaceLink>
          </li>
        ))}
      </ul>
    </div>
  );
}

function SceneText({ scene, records }: { scene: WrittenScene; records: Records }) {
  const place = records.regions.find(({ id }) => id === scene.regionId);
  const blank = !scene.summary && !scene.readAloud && !scene.gmNotes;
  return (
    <div className={written.scene}>
      {place && (
        <p className={written.where}>
          Where: <PlaceLink to={place.to}>{place.name}</PlaceLink>
        </p>
      )}
      {scene.summary && <p className={`${written.prose} ${written.summary}`}>{scene.summary}</p>}
      {scene.readAloud && (
        <ReadAloud>
          <p className={written.aloudText}>{scene.readAloud}</p>
        </ReadAloud>
      )}
      {scene.gmNotes && (
        <OnlyForYou>
          <p className={written.prose}>{scene.gmNotes}</p>
        </OnlyForYou>
      )}
      {blank && <p className={written.muted}>Nothing written in this scene yet.</p>}
    </div>
  );
}
