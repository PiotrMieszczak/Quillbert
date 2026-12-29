import type { Campaign } from "../../domains/campaign";

/** What the address asks a workspace page for (ADR-0052). */
export type PageProps = {
  campaign: Campaign;
  /** The open record's id, "new" for one being written, or null for the list. */
  record: string | null;
  /** An NPC's talks: undefined elsewhere, null for the list of them, else the open talk's id. */
  talk?: string | null;
  /** On Adventures, `record` is an uploaded or generated file being checked (ADR-0053). */
  checking?: boolean;
};
