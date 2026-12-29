// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useLocation } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { inCampaign } from "../../../../lib/inCampaign";
import { useDraftInbox } from "../../../cast";
import { screenView } from "../../../../lib/screenView";
import { useConnectionForms } from "../../model/form";
import { resetMindMap, showOnMap, useMindMap } from "../../model/mindMap";
import { MindMap } from "./MindMap";

const api = vi.hoisted(() => ({ apiFetch: vi.fn() }));
vi.mock("../../../../lib/api", () => ({ apiFetch: api.apiFetch, ApiError: class extends Error {} }));

// jsdom measures nothing, so React Flow would draw no cards.
vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);
vi.stubGlobal("DOMMatrixReadOnly", class { m22 = 1; });
Object.defineProperties(HTMLElement.prototype, { offsetWidth: { value: 900 }, offsetHeight: { value: 600 } });
HTMLElement.prototype.showPopover = function () {
  this.style.display = "block";
};
HTMLElement.prototype.scrollIntoView = (async () => {}) as unknown as typeof HTMLElement.prototype.scrollIntoView;

const node = (type: string, id: number, name: string, extra: object = {}) => ({ type, id, name, isPlayer: false, role: null, relationship: null, status: null, regionKind: null, x: null, y: null, ...extra });
const NODES = [
  node("character", 1, "Vespera Vale", { relationship: "neutral" }),
  node("character", 2, "Malrec Thorne", { relationship: "enemy", role: "Exiled noble" }),
  node("quest", 1, "What Bites at Night", { status: "inprogress" }),
  node("quest", 2, "The Old Debt", { status: "completed" }),
  node("region", 1, "Old Crypts", { regionKind: "site" }),
];
const EDGE = { id: 9, source: { type: "character", id: 1 }, target: { type: "character", id: 2 }, kind: "enemy", label: "rivals" };
const LINKS = [{ source: { type: "quest", id: 1 }, target: { type: "character", id: 1 }, kind: "giver" }];

let nodes: object[] = NODES;
let edges: object[] = [EDGE];
let wide = true;
const sent = () => api.apiFetch.mock.calls.filter(([, init]) => init?.method).map(([path, init]) => [init.method, path, init.body && JSON.parse(init.body)]);

beforeEach(() => {
  resetMindMap();
  useConnectionForms.setState({ forms: {} });
  useDraftInbox.setState({ show: null, unsaved: false });
  [nodes, edges, wide] = [NODES, [EDGE], true];
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: query.includes("max-width") && !wide, addEventListener() {}, removeEventListener() {} }));
  api.apiFetch.mockReset();
  api.apiFetch.mockImplementation(async (path: string, init?: RequestInit) => {
    if (init?.method === "PUT") return { status: 204, data: null };
    if (init?.method) {
      const made = { id: 10, ...JSON.parse(String(init.body)) };
      edges = [...edges, made];
      return { status: 201, data: made };
    }
    if (path.endsWith("/graph")) return { status: 200, data: { nodes, edges, links: nodes.length ? LINKS : [] } };
    if (path.includes("/relationships")) return { status: 200, data: edges };
    const person = (id: number, name: string) => ({ id, name, isPlayer: false, relationship: "neutral", role: null, level: null, location: null, tags: [], portraitUrl: null, playerProfile: null });
    if (path.includes("/characters")) return { status: 200, data: { items: path.includes("isPlayer=true") ? [] : [person(1, "Vespera Vale"), person(2, "Malrec Thorne")], nextCursor: null } };
    if (path.includes("/regions")) return { status: 200, data: [{ id: 1, parentRegionId: null, name: "Old Crypts", kind: "site", isNotable: false, tags: [] }] };
    return { status: 200, data: [] };
  });
});
afterEach(cleanup);

/** The address, as a page would have it. */
const At = () => {
  const { pathname, search } = useLocation();
  return <output>{pathname + search}</output>;
};
const address = () => screen.getAllByRole("status").find((node) => node.tagName === "OUTPUT")!.textContent;
const show = (at = "mindmap") =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      {inCampaign(<><MindMap campaignId="c1" /><At /></>, at)}
    </QueryClientProvider>,
  );
const card = (name: RegExp) => screen.findByRole("button", { name });

describe("the mind map on a wide screen", () => {
  it("draws every record and says what each one is", async () => {
    show();
    expect(await card(/^Vespera Vale, NPC$/)).toBeTruthy();
    expect(await card(/^Malrec Thorne, NPC, Exiled noble, enemy of the party$/)).toBeTruthy();
    expect(await card(/^What Bites at Night, Quest, in progress$/)).toBeTruthy();
    expect(screen.getByRole("list", { name: "Kinds of connection" })).toBeTruthy();
  });

  it("shows a picked card's connections and the links kept on quests, and tells Quillbert", async () => {
    show();
    const vespera = await card(/^Vespera Vale/);
    fireEvent.keyDown(vespera, { key: "Enter" });
    const side = await screen.findByRole("complementary", { name: "About Vespera Vale" });
    expect(await within(side).findByRole("button", { name: "Malrec Thorne NPC · enemy · rivals" })).toBeTruthy();
    fireEvent.click(within(side).getByRole("button", { name: "What Bites at Night Quest · gave it" }));
    // Picking a neighbour stays on the map.
    expect(await screen.findByRole("complementary", { name: "About What Bites at Night" })).toBeTruthy();
    expect(address()).toBe("/c/c1/mindmap?focus=quest:1");
    expect(screenView()).toMatchObject({ page: "mindmap", recordId: "1", recordType: "quest", filter: null });
  });

  it("saves a new connection only on Save, and draws it", async () => {
    show();
    await card(/^Vespera Vale/);
    fireEvent.click(screen.getByRole("button", { name: "Add connection" }));
    fireEvent.click(screen.getByRole("combobox", { name: "New connection" }));
    fireEvent.click(await screen.findByRole("option", { name: "Malrec Thorne" }));
    fireEvent.click(await screen.findByRole("combobox", { name: "With" }));
    fireEvent.click(await screen.findByRole("option", { name: "Old Crypts" }));
    expect(sent()).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: "Connect" }));
    await waitFor(() => expect(sent()).toEqual([["POST", "/campaigns/c1/relationships", { source: { type: "character", id: 2 }, target: { type: "region", id: 1 }, kind: "neutral", label: null }]]));
    expect(await screen.findByRole("button", { name: /^Old Crypts Place · neutral/ })).toBeTruthy();
  });

  it("saves every card's place once one has moved", async () => {
    show();
    const vespera = await card(/^Vespera Vale/);
    fireEvent.keyDown(vespera, { key: "Enter" });
    await waitFor(() => expect(vespera.classList.contains("selected")).toBe(true));
    fireEvent.keyDown(vespera, { key: "ArrowRight" });
    await waitFor(() => expect(sent()).toHaveLength(1));
    const [method, path, body] = sent()[0];
    expect([method, path, body.spots.length]).toEqual(["PUT", "/campaigns/c1/graph/spots", NODES.length]);
  });

  it("filters by kind and by quest status", async () => {
    show();
    await card(/^Vespera Vale/);
    fireEvent.click(screen.getByRole("button", { name: "Characters" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: /^Vespera Vale/ })).toBeNull());
    fireEvent.change(screen.getByLabelText("Quests to show"), { target: { value: "completed" } });
    await waitFor(() => expect(screen.queryByRole("button", { name: /^What Bites at Night/ })).toBeNull());
    expect(await card(/^The Old Debt/)).toBeTruthy();
    expect(screenView()).toMatchObject({ filter: "faction,quest,region,completed" });
  });

  it("picks the one record a search finds", async () => {
    show();
    await card(/^Vespera Vale/);
    const search = screen.getByRole("searchbox", { name: "Search the map" });
    fireEvent.change(search, { target: { value: "malrec" } });
    fireEvent.submit(search.closest("form")!);
    expect(await screen.findByRole("complementary", { name: "About Malrec Thorne" })).toBeTruthy();
    fireEvent.change(search, { target: { value: "dragon" } });
    expect(await screen.findByText(/Nothing on the map matches/)).toBeTruthy();
  });

  it("says how to begin when nothing is connected, and when there is nothing at all", async () => {
    nodes = [NODES[0], NODES[1]];
    edges = [];
    LINKS.length = 0;
    show();
    expect(await screen.findByText(/^Nothing is connected yet\. Drag from the dot/)).toBeTruthy();
    cleanup();
    nodes = [];
    show();
    expect(await screen.findByText(/^Nothing to map yet/)).toBeTruthy();
    LINKS.push({ source: { type: "quest", id: 1 }, target: { type: "character", id: 1 }, kind: "giver" });
  });
});

describe("the mind map on a phone", () => {
  it("lists the records, then one record with its connections", async () => {
    wide = false;
    show();
    fireEvent.click(await card(/^Vespera Vale NPC\s*2 connections$/));
    expect(await screen.findByRole("heading", { name: "Vespera Vale" })).toBeTruthy();
    expect(await card(/^Malrec Thorne NPC/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "All records" }));
    expect(await card(/^Old Crypts/)).toBeTruthy();
  });
});

it("brings back a hidden kind when a record of it is asked for", () => {
  useMindMap.setState({ shown: ["quest"], status: "completed" });
  act(() => showOnMap({ type: "character", id: "1" }));
  expect(useMindMap.getState()).toMatchObject({ focus: { type: "character", id: "1" }, status: null, shown: ["character", "faction", "quest", "region"] });
});
