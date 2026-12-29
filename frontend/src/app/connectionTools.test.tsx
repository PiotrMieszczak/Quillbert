// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { inCampaign } from "../lib/inCampaign";
import type { Citation } from "../domains/assistant";
import { useDraftInbox } from "../domains/cast";
import { clearConnectionDrafts, ConnectionDraftCard, Connections, useMindMap, useReplyConnections } from "../domains/relationships";
import { useScreenView } from "../lib/screenView";
import { assistantTools } from "./assistantTools";

const person = (id: number, name: string) => ({ id, name, isPlayer: false, relationship: "neutral", role: null, level: null, location: null, tags: [], portraitUrl: null, playerProfile: null });
const PEOPLE = [person(1, "Vespera Vale"), person(2, "Malrec Thorne"), person(3, "Twin"), person(4, "Twin")];
const SAVED = { id: 9, source: { type: "character", id: 1 }, target: { type: "faction", id: 1 }, kind: "neutral", label: null };

let saved: object[] = [];
const writes: { method: string; url: string; body: unknown }[] = [];
const showView = vi.fn();
const CITATIONS = [{ label: "S1", filename: "session-3.md", heading: "Down the Stair" }] as unknown as Citation[];
const tool = (name: string, args: object, id = "call_1") => assistantTools("c1", showView)({ id, name, args: JSON.stringify(args), messageId: "57" }, CITATIONS);
const draft = (...connections: object[]) => tool("open_connection_draft", { connections });
const PAIR = { fromType: "character", fromName: "vespera vale", toType: "character", toName: "Malrec Thorne" };
const COURT = { fromType: "faction", fromName: "Pale Court", toType: "character", toName: "Vespera Vale" };

beforeEach(() => {
  clearConnectionDrafts();
  useDraftInbox.setState({ show: null, unsaved: false });
  showView.mockClear();
  saved = [SAVED];
  writes.length = 0;
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
    if (init?.method) {
      const body = JSON.parse(String(init.body));
      writes.push({ method: init.method, url, body });
      const made = { id: 10, ...body };
      saved = [...saved, made];
      return json(made, 201);
    }
    if (url.includes("/relationships")) return json(saved);
    if (url.includes("/characters")) return json({ items: url.includes("isPlayer=true") ? [] : PEOPLE, nextCursor: null });
    if (url.includes("/factions")) return json([{ id: 1, name: "Pale Court", relationship: "enemy" }]);
    return json([]);
  });
});
afterEach(cleanup);

const Reply = () => useReplyConnections("57").map((origin) => <ConnectionDraftCard key={origin} campaignId="c1" origin={origin} onLeave={showView} />);
const show = (node: React.ReactNode) => render(<QueryClientProvider client={new QueryClient()}>{inCampaign(node)}</QueryClientProvider>);

describe("open_connection_draft", () => {
  it("shows a card with where each part came from, and saves only on Create", async () => {
    expect(await draft({ ...PAIR, kind: "enemy", label: "rivals", sources: { kind: ["GM", "S1", "S9"] } })).toEqual({
      text: "Drafted a connection between Vespera Vale and Malrec Thorne.",
      failed: false,
    });
    show(<Reply />);
    expect(screen.getByText("From your message · session-3.md, “Down the Stair”")).toBeTruthy();
    // The label names no source, so it is an idea.
    expect(screen.getAllByText("✦ Idea, not from your material")).toHaveLength(1);
    expect(writes).toEqual([]);
    const create = screen.getByRole("button", { name: "Create connection" }) as HTMLButtonElement;
    await waitFor(() => expect(create.disabled).toBe(false));
    fireEvent.click(create);
    expect(await screen.findByRole("article", { name: "Connected Vespera Vale and Malrec Thorne" })).toBeTruthy();
    expect(writes).toEqual([
      {
        method: "POST",
        url: "/api/v1/campaigns/c1/relationships",
        body: { source: { type: "character", id: 1 }, target: { type: "character", id: 2 }, kind: "enemy", label: "rivals" },
      },
    ]);
  });

  it("still shows it as saved when a record is past the lists' first page", async () => {
    await draft({ ...PAIR, kind: "enemy" });
    PEOPLE.splice(1, 1);
    try {
      show(<Reply />);
      const create = screen.getByRole("button", { name: "Create connection" }) as HTMLButtonElement;
      await waitFor(() => expect(create.disabled).toBe(false));
      fireEvent.click(create);
      expect(await screen.findByText("Saved")).toBeTruthy();
      expect(await screen.findByText(/not in the list/)).toBeTruthy();
    } finally {
      PEOPLE.splice(1, 0, person(2, "Malrec Thorne"));
    }
  });

  it("tells the GM to create the missing record when no pair is left", async () => {
    expect(await draft()).toMatchObject({ failed: true, text: expect.stringMatching(/must be in the campaign first/) });
  });

  it("drops a label that only repeats the kind", async () => {
    await draft({ ...PAIR, kind: "enemy", label: "enemy" });
    show(<Reply />);
    expect(screen.queryByText("In a few words")).toBeNull();
  });

  it("discards without saving", async () => {
    await draft({ ...PAIR, kind: "enemy" });
    show(<Reply />);
    fireEvent.click(screen.getByRole("button", { name: "Discard" }));
    await waitFor(() => expect(screen.queryByRole("article")).toBeNull());
    expect(writes).toEqual([]);
  });

  it.each([
    [{ ...PAIR, toName: "Malrek", kind: "enemy" }, /No character named Malrek/],
    [{ ...PAIR, toName: "Twin", kind: "enemy" }, /2 records are named Twin/],
    [{ ...PAIR, toName: "Vespera Vale", kind: "enemy" }, /cannot be connected to itself/],
    [{ ...COURT, kind: "enemy" }, /already connected/],
    [{ ...PAIR, kind: "rival" }, /not a kind of connection/],
    [PAIR, /no kind/],
    [{ ...PAIR, toType: "map", kind: "enemy" }, /cannot be connected/],
    [{ ...PAIR, kind: "enemy", notes: "x" }, /no field called notes/],
  ])("opens nothing for a bad or unclear ask, and says why: %o", async (args, why) => {
    const result = await draft(args);
    expect(result).toMatchObject({ failed: true, text: expect.stringMatching(why) });
    show(<Reply />);
    expect(screen.queryByRole("article")).toBeNull();
  });
});

describe("several at once", () => {
  it("shows a card for each connection that can open and names the rest", async () => {
    const result = await draft({ ...PAIR, kind: "enemy" }, { ...PAIR, toName: "Baron Holt", kind: "neutral" }, { ...COURT, toName: "Malrec Thorne", kind: "professional" });
    expect(result).toMatchObject({ failed: true, text: expect.stringMatching(/Drafted a connection.*No character named Baron Holt.*Drafted a connection/) });
    show(<Reply />);
    expect(screen.getAllByRole("article")).toHaveLength(2);
  });

  it.each([{}, { connections: PAIR }, { connections: Array(11).fill(PAIR) }])("opens nothing without a proper list", async (args) => {
    expect(await tool("open_connection_draft", args)).toMatchObject({ failed: true });
  });
});

describe("edit_connection", () => {
  it("drafts a pair that is not connected yet instead", async () => {
    expect(await tool("edit_connection", { ...PAIR, kind: "ally", sources: { kind: ["S1"] } })).toMatchObject({ failed: false });
    show(<Reply />);
    expect(screen.getByRole("article", { name: "Draft connection of Vespera Vale and Malrec Thorne" })).toBeTruthy();
    expect(showView).not.toHaveBeenCalled();
    expect(writes).toEqual([]);
  });

  it("opens the saved connection with the change filled in and unsaved", async () => {
    expect(await tool("edit_connection", { ...COURT, fromType: "character", fromName: "Vespera Vale", toType: "faction", toName: "Pale Court", kind: "enemy", label: "hunts her" })).toMatchObject({ failed: false });
    expect(showView).toHaveBeenCalledWith("npcs/1");
    show(<Connections campaignId="c1" type="character" id="1" />);
    expect(((await screen.findByLabelText("Kind")) as HTMLSelectElement).value).toBe("enemy");
    expect((screen.getByLabelText("In a few words") as HTMLInputElement).value).toBe("hunts her");
    expect((screen.getByRole("button", { name: "Save" }) as HTMLButtonElement).disabled).toBe(false);
    expect(writes).toEqual([]);
    // A second ask must not drop the first one's unsaved change.
    expect(await tool("edit_connection", { fromType: "character", fromName: "Vespera Vale", toType: "faction", toName: "Pale Court", kind: "ally" })).toMatchObject({ failed: true, text: expect.stringMatching(/unsaved connection/) });
  });

  it("fills it in on the open mind map, past a filter that hides the record", async () => {
    const Map = () => (useScreenView({ page: "mindmap" }), null);
    show(<Map />);
    useMindMap.setState({ shown: ["faction"] });
    expect(await tool("edit_connection", { ...COURT, fromType: "character", fromName: "Vespera Vale", toType: "faction", toName: "Pale Court", kind: "ally" })).toMatchObject({ failed: false });
    expect(showView).toHaveBeenCalledWith("mindmap?focus=character:1");
    expect(useMindMap.getState()).toMatchObject({ focus: { type: "character", id: "1" }, shown: ["character", "faction"] });
  });

  it("changes nothing over unsaved work, or without a kind for a pair that is not connected", async () => {
    expect(await tool("edit_connection", PAIR)).toMatchObject({ failed: true, text: expect.stringMatching(/not connected yet/) });
    const Unsaved = () => (useScreenView({ page: "npcs", unsaved: true }), null);
    show(<Unsaved />);
    expect(await tool("edit_connection", { fromType: "character", fromName: "Vespera Vale", toType: "faction", toName: "Pale Court", kind: "ally" })).toMatchObject({ failed: true, text: expect.stringMatching(/unsaved changes/) });
    expect(showView).not.toHaveBeenCalled();
  });
});

describe("open_mind_map", () => {
  const map = () => useMindMap.getState();

  it("opens the whole map, or one record with only the kinds asked for", async () => {
    expect(await tool("open_mind_map", { name: "" })).toEqual({ text: "Opened the mind map.", failed: false });
    expect(showView).toHaveBeenCalledWith("mindmap");
    expect(await tool("open_mind_map", { name: "vespera vale", show: ["faction"] })).toMatchObject({ failed: false });
    expect(map()).toMatchObject({ focus: { type: "character", id: "1" }, shown: ["character", "faction"] });
    expect(writes).toEqual([]);
  });

  it("opens nothing for a name it cannot place, or over unsaved work", async () => {
    expect(await tool("open_mind_map", { name: "Baron Holt" })).toMatchObject({ failed: true, text: expect.stringMatching(/Nothing named Baron Holt/) });
    expect(await tool("open_mind_map", { type: "character", name: "Twin" })).toMatchObject({ failed: true, text: expect.stringMatching(/2 records are named Twin/) });
    const Unsaved = () => (useScreenView({ page: "npcs", unsaved: true }), null);
    show(<Unsaved />);
    expect(await tool("open_mind_map", {})).toMatchObject({ failed: true, text: expect.stringMatching(/unsaved changes/) });
    expect(showView).not.toHaveBeenCalled();
  });
});
