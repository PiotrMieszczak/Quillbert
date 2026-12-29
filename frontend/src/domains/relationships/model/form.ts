import { create } from "zustand";
import type { Relationship } from "../../cast";
import { refKey, type Connection, type Ref } from "./types";

/** A connection being added (`connectionId` null) or changed on one record's page. */
export type ConnectionForm = { connectionId: string | null; other: string; kind: Relationship; label: string; dirty: boolean };

/** Open forms by the record's `refKey`. They outlive the page, so opening another record loses
 *  nothing that was typed. */
export const useConnectionForms = create<{ forms: Record<string, ConnectionForm> }>(() => ({ forms: {} }));

export const setForm = (self: Ref, form: ConnectionForm | null) =>
  useConnectionForms.setState((state) => {
    const { [refKey(self)]: _old, ...forms } = state.forms;
    return { forms: form ? { ...forms, [refKey(self)]: form } : forms };
  });

export const editForm = (connection: Connection, changes: Partial<Pick<ConnectionForm, "kind" | "label">> = {}): ConnectionForm => {
  const { kind, label } = { ...connection, ...changes };
  return { connectionId: connection.id, other: "", kind, label, dirty: kind !== connection.kind || label !== connection.label };
};

export const newForm = (other = ""): ConnectionForm => ({ connectionId: null, other, kind: "neutral", label: "", dirty: other !== "" });

export const hasTypedForm = (self: Ref) => Boolean(useConnectionForms.getState().forms[refKey(self)]?.dirty);
