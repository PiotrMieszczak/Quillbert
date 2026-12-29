import { create } from "zustand";
import { useShallow } from "zustand/react/shallow";
import { screenView } from "../../../lib/screenView";
import { RELATIONSHIPS, type Relationship } from "../../cast";
import { listConnections } from "../api/connections";
import { editForm, hasTypedForm, setForm, useConnectionForms } from "./form";
import { bringToMap, MIND_MAP, resetMindMap } from "./mindMap";
import { showRecord } from "./showRecord";
import { between, MAX_LABEL, REF_TYPES, recordWord, sameRef, type NamedRecord, type RefType } from "./types";

/** A connection Quillbert drafted. `sources` holds where each filled field came from, as the GM
 *  reads it; an empty list is an idea (ADR-0026). */
export type DraftedConnection = {
  campaignId: string;
  from: NamedRecord;
  to: NamedRecord;
  kind: Relationship;
  label: string;
  sources: { kind: string[]; label: string[] };
};

type Result = { text: string; failed: boolean };
/** Finds records by exact name, ignoring case. */
export type FindNamed = (type: RefType, name: string) => Promise<NamedRecord[]>;

type ConnectionInbox = {
  /** Draft cards by origin: the reply's message id and the call's id, "57/call_1" (ADR-0037). */
  drafts: Record<string, DraftedConnection>;
  /** Connections created from a draft, by origin. */
  created: Record<string, string>;
};

export const useConnectionInbox = create<ConnectionInbox>(() => ({ drafts: {}, created: {} }));

const fail = (text: string): Result => ({ text, failed: true });
const OFFLINE = "Couldn’t look that up. Check your connection and ask again.";

type Parsed = { ends: { type: RefType; name: string }[]; kind?: Relationship; label?: string; sources: Record<string, unknown> };

/** The arguments against the schema the server offered; a string says what is wrong. */
function parse(args: unknown): Parsed | string {
  if (typeof args !== "object" || args === null || Array.isArray(args)) return "The connection was not a set of fields.";
  const { fromType, fromName, toType, toName, kind, label, sources = {}, ...rest } = args as Record<string, unknown>;
  const [unknown] = Object.keys(rest);
  if (unknown) return `A connection has no field called ${unknown}.`;
  const ends = [
    { type: fromType, name: fromName },
    { type: toType, name: toName },
  ];
  for (const { type, name } of ends) {
    if (!REF_TYPES.includes(type as RefType)) return `“${String(type)}” cannot be connected.`;
    if (typeof name !== "string" || !name.trim()) return "It does not name both records.";
  }
  if (kind !== undefined && !RELATIONSHIPS.includes(kind as Relationship)) return `“${String(kind)}” is not a kind of connection.`;
  if (label !== undefined && (typeof label !== "string" || label.length > MAX_LABEL)) return `The label is not text of up to ${MAX_LABEL} characters.`;
  if (typeof sources !== "object" || sources === null || Array.isArray(sources)) return "The sources were not a map.";
  return {
    ends: ends.map(({ type, name }) => ({ type: type as RefType, name: (name as string).trim() })),
    kind: kind as Relationship | undefined,
    // "enemy" on an enemy says nothing, so it counts as no label.
    label: label === kind ? undefined : (label as string | undefined)?.trim(),
    sources: sources as Record<string, unknown>,
  };
}

/** Both records, or why not: a name with no match or two is reported, never guessed. */
async function findEnds(ends: Parsed["ends"], find: FindNamed): Promise<[NamedRecord, NamedRecord] | string> {
  const found: NamedRecord[] = [];
  for (const { type, name } of ends) {
    const matches = await find(type, name);
    const word = type === "character" ? "character" : recordWord({ type }).toLowerCase();
    if (matches.length === 0) return `No ${word} named ${name} in this campaign, so nothing was connected.`;
    if (matches.length > 1) return `${matches.length} records are named ${name}, so nothing was connected. Connect them on the page.`;
    found.push(matches[0]);
  }
  const [from, to] = found;
  if (sameRef(from, to)) return `${from.name} cannot be connected to itself.`;
  return [from, to];
}

/** Where a draft's card goes, and how its sources read. */
export type DraftPlace = { sourceName: (label: string) => string | undefined; messageId: string | undefined; callId: string };

/** Quillbert's `open_connection_draft` tool (ADR-0048): a card under the reply for each connection
 *  listed. One that cannot open is reported and the others still do. Nothing is saved until the GM
 *  presses Create. */
export async function draftConnectionsFromChat(campaignId: string, args: unknown, find: FindNamed, place: DraftPlace): Promise<Result> {
  const listed = typeof args === "object" && args !== null ? (args as Record<string, unknown>).connections : undefined;
  if (Array.isArray(listed) && listed.length === 0) return fail("Nothing to connect. Both records must be in the campaign first: create the missing one, then ask again.");
  if (!Array.isArray(listed) || listed.length > 10) return fail("Quillbert’s draft couldn’t open: It has no list of one to ten connections.");
  const results: Result[] = [];
  for (const [index, item] of listed.entries()) results.push(await draftOne(campaignId, item, find, { ...place, callId: `${place.callId}/${index}` }));
  return { text: results.map(({ text }) => text).join(" "), failed: results.some(({ failed }) => failed) };
}

async function draftOne(campaignId: string, args: unknown, find: FindNamed, { sourceName, messageId, callId }: DraftPlace): Promise<Result> {
  const parsed = parse(args);
  if (typeof parsed === "string") return fail(`Quillbert’s connection couldn’t open: ${parsed}`);
  if (!parsed.kind) return fail("Quillbert’s connection couldn’t open: It has no kind.");
  if (!messageId) return fail("Quillbert’s draft arrived without its reply, so nothing opened. Ask again.");
  try {
    const ends = await findEnds(parsed.ends, find);
    if (typeof ends === "string") return fail(ends);
    const [from, to] = ends;
    if (between(await listConnections(campaignId), from, to)) return fail(`${from.name} and ${to.name} are already connected. Ask to change that connection instead.`);
    const named = (field: string) => {
      const labels = parsed.sources[field];
      const names = Array.isArray(labels) ? labels.map((label) => (label === "GM" ? "your message" : typeof label === "string" ? sourceName(label) : undefined)) : [];
      // A label the reply never showed is not a source: the field counts as an idea.
      return [...new Set(names.filter((name): name is string => name !== undefined))];
    };
    const draft: DraftedConnection = { campaignId, from, to, kind: parsed.kind, label: parsed.label ?? "", sources: { kind: named("kind"), label: named("label") } };
    useConnectionInbox.setState((state) => ({ drafts: { ...state.drafts, [`${messageId}/${callId}`]: draft } }));
    return { text: `Drafted a connection between ${from.name} and ${to.name}.`, failed: false };
  } catch {
    return fail(OFFLINE);
  }
}

/** Quillbert's `edit_connection` tool (ADR-0048, on the ADR-0043 rule): opens the saved connection
 *  on the first record's page, or on the mind map when that is open, with the change filled in,
 *  for the GM to save. A pair that is not connected yet gets a draft card instead: the model mixes
 *  up the two tools. */
export async function editConnectionFromChat(campaignId: string, args: unknown, find: FindNamed, showView: (view: string) => void, place: DraftPlace): Promise<Result> {
  const parsed = parse(args);
  if (typeof parsed === "string") return fail(`Quillbert’s change couldn’t open: ${parsed}`);
  try {
    const ends = await findEnds(parsed.ends, find);
    if (typeof ends === "string") return fail(ends);
    const [from, to] = ends;
    const saved = between(await listConnections(campaignId), from, to);
    if (!saved) return parsed.kind ? await draftOne(campaignId, args, find, place) : fail(`${from.name} and ${to.name} are not connected yet.`);
    if (hasTypedForm(from)) return fail(`You have an unsaved connection on ${from.name}. Save or cancel it, then ask again.`);
    const onMap = screenView()?.page === MIND_MAP;
    if (onMap) bringToMap(from);
    const view = onMap ? MIND_MAP : showRecord(from);
    if (!view) return fail("The open page has unsaved changes. Save or discard them, then ask again.");
    const { kind, label } = parsed;
    const form = editForm(saved, { ...(kind && { kind }), ...(label !== undefined && { label }) });
    setForm(from, form);
    showView(view);
    return { text: form.dirty ? `Filled in the change to ${from.name} and ${to.name}. Press Save to keep it.` : `Opened the connection between ${from.name} and ${to.name}.`, failed: false };
  } catch {
    return fail(OFFLINE);
  }
}

/** The drafted and created connections under one reply, in the order they were drafted. */
export function useReplyConnections(messageId: string): string[] {
  return useConnectionInbox(
    useShallow((state) => {
      const origins = new Set([...Object.keys(state.drafts), ...Object.keys(state.created)]);
      return [...origins].filter((origin) => origin.startsWith(`${messageId}/`));
    }),
  );
}

export function dropConnectionDraft(origin: string, createdId?: string) {
  useConnectionInbox.setState((state) => {
    const { [origin]: _dropped, ...drafts } = state.drafts;
    return { drafts, created: createdId ? { ...state.created, [origin]: createdId } : state.created };
  });
}

/** Drops every draft and open form, and the mind map's view, e.g. when the GM leaves the campaign. */
export function clearConnectionDrafts() {
  useConnectionInbox.setState({ drafts: {}, created: {} });
  useConnectionForms.setState({ forms: {} });
  resetMindMap();
}
