import { KIND_TONE, type RegionKind } from "../model/types";
import styles from "./Regions.module.css";

const ICON: Record<RegionKind, string[]> = {
  realm: ["M4 18h16M5 18l-1-9 4.5 3L12 5l3.5 7L20 9l-1 9"],
  settlement: ["M3 20h18M5 20V10l4-3 4 3v10M13 20v-7h6v7M9 13v2"],
  district: ["M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z"],
  site: ["M12 21s-6-5.5-6-11a6 6 0 0 1 12 0c0 5.5-6 11-6 11z", "M14.2 10a2.2 2.2 0 1 1-4.4 0 2.2 2.2 0 0 1 4.4 0z"],
  building: ["M4 10l8-6 8 6M6 9v11h12V9M10 20v-5h4v5"],
  wilderness: ["M12 3l-5 8h3l-4 6h12l-4-6h3zM12 17v4"],
};

/** The gradient tile: the kind's colour and drawing, as quest and NPC tiles are drawn. */
export function RegionTile({ kind, size = "small" }: { kind: RegionKind; size?: "small" | "large" }) {
  const tone = KIND_TONE[kind];
  return (
    <span className={size === "large" ? styles.tileLarge : styles.tile} style={{ background: `linear-gradient(135deg, ${tone}, color-mix(in srgb, ${tone} 35%, transparent))` }} aria-hidden>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        {ICON[kind].map((d) => (
          <path key={d} d={d} />
        ))}
      </svg>
    </span>
  );
}

export function Star({ label }: { label?: string }) {
  return (
    <svg className={styles.star} width="13" height="13" viewBox="0 0 24 24" fill="currentColor" role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      <path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z" />
    </svg>
  );
}
