import type { ReactNode } from "react";
import { sceneName, type WrittenScene } from "../model/written";
import styles from "./Adventure.module.css";
import written from "./Written.module.css";

type SceneTrackProps = {
  scenes: WrittenScene[];
  openId: string | null;
  onOpen: (id: string) => void;
  /** Scenes with something Quillbert filled in that is not saved. */
  ideas?: Set<string>;
  /** On a phone, the open scene's content, inside the line. */
  inside?: ReactNode;
};

/** The numbered line of scenes, in the order they are planned. */
export function SceneTrack({ scenes, openId, onOpen, ideas, inside }: SceneTrackProps) {
  return (
    <ol className={styles.track}>
      {scenes.map((scene, at) => {
        const isOpen = scene.id === openId;
        const name = sceneName(scene, at);
        const idea = ideas?.has(scene.id);
        return (
          <li key={scene.id} className={isOpen ? styles.sceneOpen : styles.scene}>
            <button type="button" className={styles.sceneButton} aria-expanded={isOpen} onClick={() => onOpen(scene.id)}>
              <span className={idea ? `${styles.dot} ${written.dotIdea}` : styles.dot}>{at + 1}</span>
              <span className={written.sceneText}>
                <span className={styles.sceneTitle}>{name}</span>
                {scene.purpose.trim() && scene.purpose.trim() !== name && <span className={written.beat}>{scene.purpose}</span>}
                {scene.isOptional && <span className={written.beat}>Can be skipped</span>}
                {idea && <span className={written.ideaWord}>Idea</span>}
              </span>
            </button>
            {isOpen && inside && <div className={styles.inLine}>{inside}</div>}
          </li>
        );
      })}
    </ol>
  );
}
