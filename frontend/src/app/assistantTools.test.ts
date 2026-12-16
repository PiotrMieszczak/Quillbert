import { beforeEach, describe, expect, it, vi } from "vitest";
import { useDraftInbox } from "../domains/cast";
import { assistantTools } from "./assistantTools";

const citation = { label: "S1", documentId: "3", filename: "Paal.pdf", page: 4, heading: null, attribution: null };
const call = (args: string, name = "open_character_draft") => ({ id: "c1", name, args, messageId: "57" });

describe("assistantTools", () => {
  beforeEach(() => useDraftInbox.setState({ incoming: null, unsaved: false }));

  it("opens the draft on the NPC page with its sources named", () => {
    const showNpcs = vi.fn();
    const result = assistantTools("c1", showNpcs)(call('{"name": "Selma", "sources": {"name": ["S1"]}}'), [citation]);
    expect(result.failed).toBe(false);
    expect(showNpcs).toHaveBeenCalledWith(false);
    expect(useDraftInbox.getState().incoming).toMatchObject({ origin: "57", sources: { name: ["Paal.pdf, p. 4"] } });
  });

  it("opens a player character on the party page", () => {
    const showList = vi.fn();
    const result = assistantTools("c1", showList)(call('{"name": "Ilsa", "isPlayer": true, "class": "Scout"}'), []);
    expect(result).toMatchObject({ failed: false, text: expect.stringContaining("Party page") });
    expect(showList).toHaveBeenCalledWith(true);
    expect(useDraftInbox.getState().incoming?.draft).toMatchObject({ isPlayer: true, profile: { class: "Scout" } });
  });

  it.each([
    ["an unknown tool", call("{}", "delete_campaign")],
    ["malformed JSON", call('{"name": ')],
    ["invalid arguments", call('{"name": "Selma", "hp": 3}')],
  ])("shows an error and opens nothing for %s", (_, bad) => {
    const showNpcs = vi.fn();
    const result = assistantTools("c1", showNpcs)(bad, []);
    expect(result.failed).toBe(true);
    expect(showNpcs).not.toHaveBeenCalled();
    expect(useDraftInbox.getState().incoming).toBeNull();
  });

  it("never replaces unsaved work", () => {
    useDraftInbox.getState().setUnsaved(true);
    const showNpcs = vi.fn();
    const result = assistantTools("c1", showNpcs)(call('{"name": "Selma"}'), []);
    expect(result).toMatchObject({ failed: true });
    expect(showNpcs).not.toHaveBeenCalled();
  });
});

describe("assistantTools without a campaign", () => {
  it("opens nothing", () => {
    useDraftInbox.setState({ incoming: null, unsaved: false });
    const showNpcs = vi.fn();
    expect(assistantTools(null, showNpcs)(call('{"name": "Selma"}'), [])).toMatchObject({ failed: true });
    expect(useDraftInbox.getState().incoming).toBeNull();
  });
});
