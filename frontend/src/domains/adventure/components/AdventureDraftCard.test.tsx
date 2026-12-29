// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { inCampaign } from "../../../lib/inCampaign";
import { deskOf, NEW, resetDesks } from "../model/desk";
import { clearAdventureDrafts, parseAdventureDraft, putAdventureInChat, type ChatAdventure } from "../model/draftFromChat";
import type { Adventure, AdventureDraft } from "../model/written";
import { AdventureDraftCard } from "./AdventureDraftCard";

const save = vi.fn();
let saved: Adventure[] = [];
vi.mock("../api/adventures", () => ({ useAdventures: () => ({ data: saved }), useSaveAdventure: () => save }));

const records = { characters: [{ id: "1", name: "Mira Vell" }], factions: [], regions: [] };
const onAsk = vi.fn();
const onShowForm = vi.fn();

function show(props: Partial<Parameters<typeof AdventureDraftCard>[0]> = {}) {
  const args = {
    title: "Low Tide",
    premise: "The tide stopped.",
    background: "Yae sold it.",
    hooks: [{ text: "Mira’s ship lies stranded.", kind: "social", sources: ["S1"] }],
    scenes: [{ title: "The docks", purpose: "Hook", summary: "The ferry burns." }],
    characters: [{ name: "Mira Vell", role: "the one asked" }, { name: "Yae", role: "harbourmaster" }],
    factions: [{ name: "The Undertow" }],
  };
  putAdventureInChat(parseAdventureDraft(args, () => "Tides.pdf, p. 4") as ChatAdventure, "c1", "57", "call_1");
  return render(inCampaign(<AdventureDraftCard campaignId="c1" origin="57/call_1" records={records} onShowForm={onShowForm} onLeave={() => {}} onAsk={onAsk} {...props} />));
}
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));

beforeEach(() => {
  saved = [];
  for (const mock of [save, onAsk, onShowForm]) mock.mockReset();
  resetDesks();
  clearAdventureDrafts();
});
afterEach(cleanup);

it("shows what is sourced, what is an idea, and saves only on Create", async () => {
  save.mockImplementation(async (_id: null, draft: AdventureDraft) => {
    saved = [{ ...draft, id: "7", sourceId: null }];
    return saved[0];
  });
  show();
  expect(screen.getByText("From Tides.pdf, p. 4")).toBeTruthy();
  expect(screen.getAllByText("✦ Idea").length).toBeGreaterThan(2);
  expect(save).not.toHaveBeenCalled();
  press("Create Low Tide");
  expect(await screen.findByRole("link", { name: "Open Low Tide" })).toBeTruthy();
  expect(save).toHaveBeenCalledExactlyOnceWith(null, expect.objectContaining({ title: "Low Tide", notes: "", characters: [{ id: "1", role: "the one asked" }] }));
});

it("offers a draft for each name the campaign lacks", () => {
  show();
  press("Draft the NPC Yae");
  expect(onAsk).toHaveBeenCalledWith(expect.stringMatching(/NPC “Yae” \(harbourmaster\).*“Low Tide”/));
  expect(screen.getByRole("link", { name: "Add the faction The Undertow" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: /Mira Vell/ })).toBeNull();
});

it("goes to the page as a draft, which is then created there and not twice", () => {
  show();
  press("Edit on page");
  expect(onShowForm).toHaveBeenCalled();
  expect(deskOf("c1", NEW)?.origin).toBe("57/call_1");
  expect(save).not.toHaveBeenCalled();
  expect(screen.queryByRole("button", { name: "Create Low Tide" })).toBeNull();
  press("Go to the page");
  expect(onShowForm).toHaveBeenCalledTimes(2);
});

it("keeps the draft and says why when it could not be created", async () => {
  save.mockRejectedValue(new Error("offline"));
  show();
  press("Create Low Tide");
  expect((await screen.findByRole("alert")).textContent).toContain("Low Tide was not created.");
  await waitFor(() => expect(screen.getByRole<HTMLButtonElement>("button", { name: "Create Low Tide" }).disabled).toBe(false));
});

it("waits for the campaign’s names before it can be created", () => {
  show({ records: "loading" });
  expect(screen.getByRole<HTMLButtonElement>("button", { name: "Create Low Tide" }).disabled).toBe(true);
  expect(screen.queryByText("Not in the campaign yet")).toBeNull();
});

it("goes away on Discard", () => {
  show();
  press("Discard");
  expect(screen.queryByRole("article")).toBeNull();
});
