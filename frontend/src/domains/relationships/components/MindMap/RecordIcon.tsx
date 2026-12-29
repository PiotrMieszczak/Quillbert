import type { NamedRecord } from "../../model/types";

/** The rail's own drawings (app/shell/NavIcon), so a kind of record looks the same everywhere. */
const PATHS = {
  character: ["M10 10a3 3 0 1 0 0-6 3 3 0 0 0 0 6z", "M4 17c0-3.3 2.7-5 6-5s6 1.7 6 5"],
  faction: ["M5 17V4l7 1.5L18 4v9l-6 1.5L5 13", "M5 4v13"],
  quest: ["M5 3h7l3 3v11a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z", "M7 9l1.6 1.6L12 7"],
  region: ["M10 18s-5-4.6-5-9.2a5 5 0 0 1 10 0C15 13.4 10 18 10 18z", "M10 10.6a1.8 1.8 0 1 0 0-3.6 1.8 1.8 0 0 0 0 3.6z"],
};

export function RecordIcon({ type, size = 16 }: { type: NamedRecord["type"]; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {PATHS[type].map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  );
}
