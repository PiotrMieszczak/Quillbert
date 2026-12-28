import { emptySession, isDay, LIMITS, type Session, type SessionDraft } from "./types";

/** What Quillbert may fill in a session. The summary is never among them (#277 drafts it). */
export type SessionField = "title" | "playedOn" | "duration" | "tags" | "log" | "addToLog";

export const FIELD_LABELS: Record<SessionField, string> = {
  title: "Title",
  playedOn: "Played on",
  duration: "Length",
  tags: "Tags",
  log: "Log",
  addToLog: "Added to the log",
};

const TEXT_LIMITS = { title: LIMITS.title, duration: LIMITS.duration, log: 20_000, addToLog: 20_000 } as const;
const MAX_TAGS = 8;

/** One filled field: its text, and where it came from. No source is an idea. */
export type SessionChange = { field: SessionField; text: string; sources: string[] };

/** Reads a call's fields against the schema the server offered. Anything else is an error, and
 *  nothing opens. `sourceName` turns an `S` label into what the GM reads; "GM" is what they
 *  said in the chat. */
function readFields(args: unknown, allowed: SessionField[], sourceName: (label: string) => string | undefined): SessionChange[] | { error: string } {
  if (typeof args !== "object" || args === null || Array.isArray(args)) return { error: "it was not a set of fields." };
  const given = args as Record<string, unknown>;
  const cited = given.sources ?? {};
  if (typeof cited !== "object" || cited === null || Array.isArray(cited)) return { error: "its sources were not a map." };
  const changes: SessionChange[] = [];
  for (const [key, value] of Object.entries(given)) {
    if (key === "sources" || key === "sessionId") continue;
    const field = key as SessionField;
    if (!allowed.includes(field)) return { error: `it has a field the session page doesn’t: ${key}.` };
    let text: string;
    if (field === "tags") {
      const tags = Array.isArray(value) ? value : [];
      if (!Array.isArray(value) || tags.length > MAX_TAGS || !tags.every((tag) => typeof tag === "string" && tag.length <= 40)) {
        return { error: `its tags are not up to ${MAX_TAGS} short words.` };
      }
      // A tag is typed between commas on the page, so it can't hold one.
      text = tags.map((tag: string) => tag.replaceAll(",", " ").trim()).filter(Boolean).join(", ");
    } else if (field === "playedOn") {
      if (typeof value !== "string" || !isDay(value)) return { error: `“${String(value)}” is not a date.` };
      text = value;
    } else {
      if (typeof value !== "string" || value.length > TEXT_LIMITS[field]) return { error: `its ${key} is not text of up to ${TEXT_LIMITS[field]} characters.` };
      text = value.trim();
    }
    if (!text) continue;
    const labels = (cited as Record<string, unknown>)[key];
    const names = Array.isArray(labels)
      ? labels.map((label) => (label === "GM" ? "your message" : typeof label === "string" ? sourceName(label) : undefined))
      : [];
    // A label the reply never showed is not a source: the field counts as an idea.
    changes.push({ field, text, sources: [...new Set(names.filter((name): name is string => name !== undefined))] });
  }
  return changes;
}

const CREATE_FIELDS: SessionField[] = ["title", "playedOn", "duration", "tags", "log"];
const EDIT_FIELDS: SessionField[] = ["title", "playedOn", "duration", "tags", "addToLog"];

/** A session Quillbert drafted: the draft the page takes, and each filled field's source. */
export type AssistantSessionDraft = { draft: SessionDraft; fields: SessionChange[]; dateGiven: boolean };

export function parseSessionDraft(args: unknown, sourceName: (label: string) => string | undefined): AssistantSessionDraft | { error: string } {
  const fields = readFields(args, CREATE_FIELDS, sourceName);
  if ("error" in fields) return fields;
  const draft = emptySession();
  for (const { field, text } of fields) if (field !== "addToLog") draft[field] = text;
  if (!draft.title) return { error: "it has no title." };
  return { draft, fields, dateGiven: fields.some(({ field }) => field === "playedOn") };
}

export function parseSessionEdit(args: unknown, sourceName: (label: string) => string | undefined): SessionChange[] | { error: string } {
  const fields = readFields(args, EDIT_FIELDS, sourceName);
  if ("error" in fields) return fields;
  return fields.length ? fields : { error: "it changed nothing." };
}

/** The session number a call names; null when it names none, undefined when it is no number. */
export function sessionIdIn(args: unknown): string | null | undefined {
  const id = (args as { sessionId?: unknown } | null)?.sessionId;
  if (id === undefined || id === null) return null;
  return typeof id === "number" && Number.isInteger(id) ? String(id) : undefined;
}

/** The session with the changes filled in. New log text goes at the end, as its own paragraph. */
export function applyEdit(before: SessionDraft, changes: SessionChange[]): SessionDraft {
  const after = { ...before };
  for (const { field, text } of changes) {
    if (field === "addToLog") after.log = [before.log.trimEnd(), text].filter(Boolean).join("\n\n");
    else after[field] = text;
  }
  return after;
}

/** The session a call names, or the open one; undefined when the campaign has none such. */
export const findSession = (sessions: Session[], id: string | null) => sessions.find((session) => session.id === id);
