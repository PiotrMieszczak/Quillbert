/** A played session as the page edits it: blank text is "", never null. */
export type Session = {
  id: string;
  title: string;
  /** The day it was played, YYYY-MM-DD, in no time zone. */
  playedOn: string;
  duration: string;
  tags: string[];
  summary: string;
  log: string;
};

/** Tags are typed as one comma-separated line and split on save, as on the other pages. */
export type SessionDraft = Omit<Session, "id" | "tags"> & { tags: string };

/** The longest values the server takes (docs/api-contract.md → Sessions). */
export const LIMITS = { title: 120, duration: 40, tags: 800, summary: 20_000, log: 100_000 } as const;

/** Today where the GM is: their evening is already tomorrow in UTC. */
export function localDay(now = new Date()) {
  const two = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
}

/** True for a real calendar day as YYYY-MM-DD; "2026-02-30" is not one. */
export function isDay(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

const inUtc = (day: string, options: Intl.DateTimeFormatOptions) =>
  isDay(day) ? new Intl.DateTimeFormat("en-GB", { ...options, timeZone: "UTC" }).format(new Date(`${day}T00:00:00Z`)) : "";

/** "5 July 2026" */
export const longDay = (day: string) => inUtc(day, { day: "numeric", month: "long", year: "numeric" });
/** The date tile: "5" over "Jul". */
export const tileDay = (day: string) => ({ day: inUtc(day, { day: "numeric" }), month: inUtc(day, { month: "short" }) });

export const emptySession = (): SessionDraft => ({ title: "", playedOn: localDay(), duration: "", tags: "", summary: "", log: "" });

export const toDraft = ({ id: _id, ...session }: Session): SessionDraft => ({ ...session, tags: session.tags.join(", ") });

export const splitTags = (line: string) =>
  line
    .split(",")
    .map((tag) => tag.trim())
    .filter(Boolean);

export const sameDraft = (a: SessionDraft, b: SessionDraft) => (Object.keys(a) as (keyof SessionDraft)[]).every((key) => a[key] === b[key]);
