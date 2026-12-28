import { KIND_LABEL, type Region } from "../model/types";
import { RegionTile } from "./RegionBits";
import styles from "./Regions.module.css";

/** A place at a glance, read-only: what a map marker shows of the place it links to. */
export function RegionPreview({ region, within }: { region: Region; within: Region | null }) {
  return (
    <div className={styles.preview}>
      <div className={styles.previewHead}>
        <RegionTile kind={region.kind} />
        <div className={styles.previewName}>
          <strong>{region.name}</strong>
          <span>{within ? `${KIND_LABEL[region.kind]} in ${within.name}` : KIND_LABEL[region.kind]}</span>
        </div>
      </div>
      <p className={region.summary ? undefined : styles.previewNone}>{region.summary || "No summary yet."}</p>
    </div>
  );
}
