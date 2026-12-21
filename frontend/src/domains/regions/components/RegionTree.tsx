import { useState } from "react";
import { ancestorsOf, childrenOf, type Region } from "../model/types";
import { Star } from "./RegionBits";
import styles from "./Regions.module.css";

type RegionTreeProps = {
  regions: Region[];
  currentId: string | null;
  onOpen: (id: string) => void;
};

/** Every place, nested, for jumping anywhere. The current place's branch opens by itself.
 *  Plain lists of buttons, not an ARIA tree: Tab reaches every row. */
export function RegionTree({ regions, currentId, onOpen }: RegionTreeProps) {
  // Branches the GM opened or closed by hand; the rest follow the current place.
  const [toggled, setToggled] = useState<Record<string, boolean>>({});
  // The current place's own branch opens too, so what is inside it shows.
  const onPath = new Set(currentId ? [...ancestorsOf(regions, currentId).map((region) => region.id), currentId] : []);
  const isOpen = (id: string) => toggled[id] ?? onPath.has(id);

  const branch = (parentId: string | null, depth: number) => {
    const kids = childrenOf(regions, parentId);
    if (!kids.length) return null;
    return (
      <ul className={styles.treeList}>
        {kids.map((region) => {
          const hasKids = regions.some((other) => other.parentId === region.id);
          const open = hasKids && isOpen(region.id);
          return (
            <li key={region.id}>
              <div className={region.id === currentId ? styles.rowOn : styles.row} style={{ paddingLeft: 4 + depth * 14 }}>
                {hasKids ? (
                  <button type="button" className={styles.caret} aria-label={`Places in ${region.name}`} aria-expanded={open} onClick={() => setToggled({ ...toggled, [region.id]: !open })}>
                    <svg width="10" height="10" viewBox="0 0 10 10" fill="currentColor" aria-hidden style={{ transform: open ? "rotate(90deg)" : undefined }}>
                      <path d="M3 1.5L7.5 5 3 8.5z" />
                    </svg>
                  </button>
                ) : (
                  <span className={styles.caretSpace} />
                )}
                <button type="button" className={styles.rowName} aria-current={region.id === currentId ? "page" : undefined} onClick={() => onOpen(region.id)}>
                  <span className={styles.rowText}>{region.name}</span>
                  {region.isNotable && <Star label="Notable" />}
                </button>
              </div>
              {open && branch(region.id, depth + 1)}
            </li>
          );
        })}
      </ul>
    );
  };

  return branch(null, 0);
}
