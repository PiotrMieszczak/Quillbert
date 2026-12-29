import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { ApiError } from "../../../../lib/api";
import { PlaceLink } from "../../../../lib/PlaceLink";
import { Combobox } from "../../../../ui/components";
import { RELATIONSHIP_TONE, RELATIONSHIPS, type Relationship } from "../../../cast";
import { useQuests } from "../../../quests";
import { connectionsKey, createConnection, deleteConnection, updateConnection, useConnections } from "../../api/connections";
import { useRecords } from "../../api/records";
import { editForm, newForm, setForm, useConnectionForms, type ConnectionForm } from "../../model/form";
import { mapPlaceOf } from "../../model/mindMap";
import { kindLabel, MAX_LABEL, otherEnd, placeOf, recordWord, refKey, type Connection, type NamedRecord, type Ref, type RefType } from "../../model/types";
import styles from "./Connections.module.css";

type ConnectionsProps = {
  campaignId: string;
  /** The saved record whose page this sits on. */
  type: RefType;
  id: string;
  /** On the mind map: every link kept as a field of a quest or a place, not only the quests. */
  links?: { record: NamedRecord; how: string }[];
  /** On the mind map: picking a record moves the map to it instead of leaving. */
  onPick?: (record: NamedRecord) => void;
};

const GROUP = { npc: "NPCs", player: "Party", faction: "Factions", quest: "Quests", region: "Places" };
const groupOf = ({ type, isPlayer }: NamedRecord) => GROUP[type === "character" ? (isPlayer ? "player" : "npc") : type];
const reason = (failure: unknown) => (failure instanceof ApiError ? failure.message : "Check your connection and try again.");

/** How one record is connected to others (ADR-0048), beside its page. Each connection is saved by
 *  its own form, apart from the page's Save. Quests a character gave, or that are set in a place,
 *  are listed too: those are fields of the quest, changed there. */
export function Connections({ campaignId, type, id, links, onPick }: ConnectionsProps) {
  const self: Ref = { type, id };
  const headingId = useId();
  const queryClient = useQueryClient();
  const connections = useConnections(campaignId);
  const records = useRecords(campaignId);
  const quests = useQuests(campaignId).data ?? [];
  const form = useConnectionForms((state) => state.forms[refKey(self)]);

  const refresh = () => queryClient.invalidateQueries({ queryKey: connectionsKey(campaignId) });
  const edit = (next: ConnectionForm | null) => setForm(self, next);

  const mine = (connections.data ?? []).flatMap((connection) => {
    const other = otherEnd(connection, self);
    // Past the lists' first page a name is not known; its type still says what it is.
    return other && records ? [{ connection, other: records.get(refKey(other)) ?? { ...other, name: `${recordWord(other)} not in the list` } }] : [];
  });
  const fields =
    links ??
    quests
      .filter((quest) => (type === "character" ? quest.giverId === id : type === "region" && quest.regionId === id))
      .map((quest) => ({ record: { type: "quest" as const, id: quest.id, name: quest.title }, how: type === "character" ? "gave it" : "set here" }));
  const taken = new Set([refKey(self), ...mine.map(({ other }) => refKey(other))]);
  const choices = [...(records?.values() ?? [])].filter((record) => !taken.has(refKey(record)));

  return (
    <section className={styles.section} aria-labelledby={headingId}>
      <div className={styles.head}>
        <h2 id={headingId} className={styles.title}>
          Connections
        </h2>
        {records && connections.data && !form && choices.length > 0 && (
          <button type="button" className={styles.quiet} onClick={() => edit(newForm())}>
            + Add
          </button>
        )}
      </div>
      {connections.error ? (
        <p className={styles.error} role="alert">
          Could not load the connections. {reason(connections.error)}
        </p>
      ) : !connections.data || !records ? (
        <p className={styles.none}>Loading…</p>
      ) : (
        <>
          {form?.connectionId === null && (
            <Form
              form={form}
              choices={choices}
              onChange={edit}
              onSave={async () => {
                const other = records.get(form.other);
                if (other) await createConnection(campaignId, self, other, form.kind, form.label);
                await refresh();
              }}
            />
          )}
          {mine.length + fields.length === 0 && !form && (
            <p className={styles.none}>{choices.length ? "Not connected to anyone or anything yet." : "Add another character, faction, quest or place to connect this to."}</p>
          )}
          {mine.length + fields.length > 0 && (
            <ul className={styles.list} aria-labelledby={headingId}>
              {mine.map(({ connection, other }) =>
                form?.connectionId === connection.id ? (
                  <li key={connection.id}>
                    <Form
                      form={form}
                      name={other.name}
                      onChange={(next) => edit(next && editForm(connection, next))}
                      onSave={async () => {
                        await updateConnection(campaignId, connection.id, form.kind, form.label);
                        await refresh();
                      }}
                      onRemove={async () => {
                        await deleteConnection(campaignId, connection.id);
                        await refresh();
                      }}
                    />
                  </li>
                ) : (
                  <Row key={connection.id} connection={connection} other={other} onPick={onPick} onEdit={form?.dirty ? undefined : () => edit(editForm(connection))} />
                ),
              )}
              {fields.map(({ record, how }) => (
                <li key={`${how} ${refKey(record)}`} className={styles.row}>
                  <Open record={record} onPick={onPick}>
                    <span className={styles.ring} aria-hidden />
                    <span className={styles.text}>
                      <span className={styles.name}>{record.name}</span>{" "}
                      <span className={styles.how}>{`${recordWord(record)} · ${how}`}</span>
                    </span>
                  </Open>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      {!onPick && (
        <PlaceLink to={mapPlaceOf(self)} className={styles.map}>
          Show on the mind map
        </PlaceLink>
      )}
    </section>
  );
}

/** The other record: a link to its page, or on the mind map a button that moves the map to it. */
function Open({ record, onPick, children }: { record: NamedRecord; onPick?: (record: NamedRecord) => void; children: ReactNode }) {
  return onPick ? (
    <button type="button" className={styles.open} onClick={() => onPick(record)}>
      {children}
    </button>
  ) : (
    <PlaceLink to={placeOf(record)} className={styles.open}>
      {children}
    </PlaceLink>
  );
}

function Row({ connection, other, onPick, onEdit }: { connection: Connection; other: NamedRecord; onPick?: (record: NamedRecord) => void; onEdit?: () => void }) {
  return (
    <li className={styles.row} style={{ "--tone": RELATIONSHIP_TONE[connection.kind] } as CSSProperties}>
      <Open record={other} onPick={onPick}>
        <span className={styles.dot} aria-hidden />
        <span className={styles.text}>
          <span className={styles.name}>{other.name}</span>{" "}
          <span className={styles.how}>{[recordWord(other), kindLabel(connection.kind).toLowerCase(), connection.label].filter(Boolean).join(" · ")}</span>
        </span>
      </Open>
      {/* Hidden while another connection has typed changes, so they are never dropped. */}
      {onEdit && (
        <button type="button" className={styles.edit} aria-label={`Change the connection with ${other.name}`} title="Change" onClick={onEdit}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4" />
          </svg>
        </button>
      )}
    </li>
  );
}

type FormProps = {
  form: ConnectionForm;
  /** The records to pick from, for a new connection. */
  choices?: NamedRecord[];
  /** The other record, for a saved one. */
  name?: string;
  onChange: (form: ConnectionForm | null) => void;
  onSave: () => Promise<void>;
  onRemove?: () => Promise<void>;
};

/** Not a <form>: it sits inside the record page's own, so Enter must save only this. */
function Form({ form, choices, name, onChange, onSave, onRemove }: FormProps) {
  const ids = { other: useId(), kind: useId(), label: useId() };
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  // Opened by the GM or from the chat: bring it into view, below a long page on a phone.
  useEffect(() => {
    // In braces: newer Chrome returns a promise here, which React would take for a clean-up.
    box.current?.scrollIntoView?.({ block: "nearest" });
  }, []);

  const ready = !busy && form.dirty && (form.connectionId !== null || form.other !== "");
  const set = (changes: Partial<ConnectionForm>) => onChange({ ...form, ...changes, dirty: true });
  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
      onChange(null);
    } catch (failure) {
      setError(reason(failure));
      setBusy(false);
    }
  };

  return (
    <div ref={box} className={styles.form} role="group" aria-label={name ? `Connection with ${name}` : "New connection"}>
      {name ? (
        <p className={styles.name}>{name}</p>
      ) : (
        <div className={styles.field}>
          <label htmlFor={ids.other}>With</label>
          <Combobox
            id={ids.other}
            value={form.other}
            placeholder="Character, faction, quest or place"
            options={(choices ?? []).map((record) => ({ value: refKey(record), label: record.name, group: groupOf(record) }))}
            onChange={(other) => set({ other })}
          />
        </div>
      )}
      <div className={styles.field}>
        <label htmlFor={ids.kind}>Kind</label>
        <select id={ids.kind} value={form.kind} onChange={(event) => set({ kind: event.target.value as Relationship })}>
          {RELATIONSHIPS.map((kind) => (
            <option key={kind} value={kind}>
              {kindLabel(kind)}
            </option>
          ))}
        </select>
      </div>
      <div className={styles.field}>
        <label htmlFor={ids.label}>In a few words</label>
        <input
          id={ids.label}
          value={form.label}
          maxLength={MAX_LABEL}
          placeholder="e.g. owes her 200 gold"
          onChange={(event) => set({ label: event.target.value })}
          onKeyDown={(event) => {
            if (event.key !== "Enter") return;
            event.preventDefault();
            if (ready) void run(onSave);
          }}
        />
      </div>
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
      <div className={styles.actions}>
        {onRemove && (
          <button type="button" className={styles.danger} disabled={busy} onClick={() => (removing ? void run(onRemove) : setRemoving(true))}>
            {removing ? "Yes, remove" : "Remove"}
          </button>
        )}
        <button type="button" className={styles.quiet} disabled={busy} onClick={() => (removing ? setRemoving(false) : onChange(null))}>
          {removing ? "Keep" : "Cancel"}
        </button>
        {!removing && (
          <button type="button" className={styles.save} disabled={!ready} onClick={() => void run(onSave)}>
            {name ? "Save" : "Connect"}
          </button>
        )}
      </div>
    </div>
  );
}
