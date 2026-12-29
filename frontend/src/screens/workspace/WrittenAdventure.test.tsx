// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createMemoryRouter, RouterProvider, useParams } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { editAdventureFromChat, resetDesks } from "../../domains/adventure";
import type { Campaign } from "../../domains/campaign";
import { screenView } from "../../lib/screenView";
import { Adventures } from "./Adventures";

vi.mock("../../lib/supabase", () => ({ supabase: { auth: { getSession: async () => ({ data: { session: null } }) } } }));

const scene = (id: number, title: string, some: object = {}) => ({ id, title, purpose: null, summary: null, readAloud: null, gmNotes: null, regionId: null, isOptional: false, ...some });
const lowTide = {
  id: 7,
  title: "Low Tide",
  status: "ready",
  premise: "Salt and debt.",
  background: null,
  timeline: "Night one: the tide.",
  notes: null,
  levelRange: "4 to 6",
  regionId: 41,
  sourceDocumentId: 70,
  endings: ["The bell sinks"],
  hooks: [{ id: 5, text: "A widow asks", kind: "social", motivation: "Duty", isProactive: true }],
  scenes: [scene(1, "The pier", { purpose: "Hook" }), scene(2, "The ambush", { readAloud: "Rocks fall.", gmNotes: "Yae pays them." })],
  characters: [{ id: 31, role: "the client" }],
  factions: [],
};
let saved: (typeof lowTide)[];
let sent: { method: string; path: string; body: Record<string, unknown> | null }[];
let refuse: string | null;

function answer(path: string, method: string, body: Record<string, unknown> | null): [unknown, number] {
  const id = Number(/adventures\/(\d+)/.exec(path)?.[1]);
  if (method === "DELETE") saved = saved.filter((one) => one.id !== id);
  if (method === "POST" || method === "PATCH") {
    if (refuse) return [{ detail: refuse }, 422];
    const scenes = (body!.scenes as object[]).map((one, at) => ({ id: 100 + at, ...one }));
    const whole = { ...lowTide, ...body, scenes, id: method === "POST" ? 9 : id } as typeof lowTide;
    saved = method === "POST" ? [whole, ...saved] : saved.map((one) => (one.id === id ? whole : one));
    return [whole, 200];
  }
  if (path.endsWith("/adventures")) return [saved, 200];
  if (path.endsWith("/regions")) return [[{ id: 41, name: "Port Kessel", parentRegionId: null, kind: "settlement", isNotable: false, tags: [] }], 200];
  if (path.includes("/characters")) return [{ items: path.includes("isPlayer=false") ? [{ id: 31, name: "Yae", isPlayer: false, relationship: "ally", tags: [], playerProfile: null }] : [], nextCursor: null }, 200];
  if (path.endsWith("/quests")) return [[{ id: 61, title: "The Drowned Bell", status: "inprogress", parentQuestId: null, stepsDone: 0, stepsTotal: 0, giverCharacterId: null, regionId: null, adventureId: 7 }], 200];
  if (path.endsWith("/campaigns/3/documents")) return [[{ id: 70, title: null, filename: "adventure-7-low-tide.md", kind: "Markdown", system: null, status: "indexed", pageCount: null, meta: "", progress: null, error: null }], 200];
  return [[], 200];
}

beforeEach(() => {
  resetDesks();
  saved = [lowTide];
  sent = [];
  refuse = null;
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    const { pathname, search } = new URL(url, "http://localhost");
    const method = init?.method ?? "GET";
    const body = init?.body ? JSON.parse(String(init.body)) : null;
    if (method !== "GET") sent.push({ method, path: pathname, body });
    const [out, status] = answer(pathname + search, method, body);
    return new Response(method === "DELETE" ? null : JSON.stringify(out), { status: method === "DELETE" ? 204 : status, headers: { "Content-Type": "application/json" } });
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function open(at: string) {
  const Page = () => {
    const [part, id] = (useParams()["*"] ?? "").split("/");
    return <Adventures campaign={{ id: "3", name: "Blackmoor" } as Campaign} record={(part === "check" ? id : part) || null} checking={part === "check"} />;
  };
  const router = createMemoryRouter([{ path: "/c/:campaignId/adventures/*", element: <Page /> }], { initialEntries: [`/c/3/adventures${at}`] });
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return () => (router.state.location.pathname + router.state.location.search).replace("/c/3/adventures", "");
}
const click = async (name: string | RegExp) => fireEvent.click(await screen.findByRole("button", { name }));
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe("the list", () => {
  it("lists written adventures, and keeps their own documents out of the uploads", async () => {
    open("");
    expect((await screen.findByRole("link", { name: /Low Tide/ })).getAttribute("href")).toBe("/c/3/adventures/7");
    expect(await screen.findByText(/Nothing uploaded yet/)).toBeTruthy();
    expect(screen.queryByText(/adventure-7/)).toBeNull();
  });
});

describe("a written adventure", () => {
  it("reads as saved, with the scene its address names", async () => {
    open("/7?scene=2");
    const ambush = within(await screen.findByRole("region", { name: "The ambush" }));
    expect(ambush.getByText("Read aloud").parentElement!.textContent).toContain("Rocks fall.");
    expect(ambush.getByText("Only for you").parentElement!.textContent).toContain("Yae pays them.");
    expect((await screen.findByRole("link", { name: "Port Kessel" })).getAttribute("href")).toBe("/c/3/regions/41");
    expect((await screen.findByRole("link", { name: /Yae/ })).getAttribute("href")).toBe("/c/3/npcs/31");
    expect((await screen.findByRole("link", { name: "The Drowned Bell" })).getAttribute("href")).toBe("/c/3/quests/61");
    expect(screen.getByRole("link", { name: "Check" }).getAttribute("href")).toBe("/c/3/adventures/check/70");
    expect(screenView()).toMatchObject({ page: "adventures", recordId: "7", sceneId: 2, creating: false, unsaved: false });
  });

  it("saves what was changed, moved and added, and nothing before Save", async () => {
    const at = open("/7?scene=2");
    await click("Edit");
    expect((screen.getByRole("button", { name: "Save changes" }) as HTMLButtonElement).disabled).toBe(true);
    type("Scene title", "The trap");
    await click("Move earlier");
    await click("Add scene after 1");
    type("Scene title", "The tide turns");
    expect(sent).toEqual([]);
    await click("Save changes");
    await waitFor(() => expect(at()).toBe("/7?scene=101"));
    expect(sent).toHaveLength(1);
    expect(sent[0].body!.scenes).toMatchObject([{ id: 2, title: "The trap", gmNotes: "Yae pays them." }, { title: "The tide turns" }, { id: 1, title: "The pier" }]);
    expect((sent[0].body!.scenes as object[])[1]).not.toHaveProperty("id");
    expect(await screen.findByRole("region", { name: "The tide turns" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Edit" })).toBeTruthy();
  });

  it("asks before it removes a scene with text, and Discard brings it back", async () => {
    open("/7");
    await click("Edit");
    await click("Remove scene");
    fireEvent.click(within(screen.getByRole("group", { name: "Remove this scene?" })).getByRole("button", { name: "Remove" }));
    expect(screen.queryByRole("button", { name: /The pier/ })).toBeNull();
    await click("Discard");
    expect(await screen.findByRole("button", { name: /The pier/ })).toBeTruthy();
    expect(sent).toEqual([]);
  });

  it("keeps the writing when the server refuses it", async () => {
    refuse = "the adventure's place is not in this campaign";
    open("/7");
    await click("Edit");
    type("Premise", "New words");
    await click("Save changes");
    expect((await screen.findByRole("alert")).textContent).toContain(refuse);
    expect((screen.getByLabelText("Premise") as HTMLTextAreaElement).value).toBe("New words");
  });

  it("marks what Quillbert filled in, until the GM rewrites or undoes it", async () => {
    open("/7");
    await screen.findByRole("button", { name: "Edit" });
    await act(async () => {
      await editAdventureFromChat("3", { premise: "Quillbert's", timeline: "His too" }, async () => [], "7", () => {});
    });
    expect(screen.getAllByText("Idea")).toHaveLength(2);
    type("Premise", "Mine");
    expect(screen.getAllByText("Idea")).toHaveLength(1);
    expect(screen.queryByRole("button", { name: /Undo/ })).toBeNull();
    expect(sent).toEqual([]);
  });

  it("asks before it deletes, then shows the list", async () => {
    const at = open("/7");
    await click("Delete");
    expect(sent).toEqual([]);
    await click("Delete");
    await waitFor(() => expect(at()).toBe(""));
    expect(sent.map(({ method }) => method)).toEqual(["DELETE"]);
  });
});

describe("a new adventure", () => {
  it("starts from a layout, and takes its own address once saved", async () => {
    const at = open("/new");
    await click(/Five-room dungeon/);
    expect(screen.getAllByRole("listitem").map((item) => item.textContent)).toEqual(["1Entrance", "2Obstacle", "3Setback", "4Climax", "5Reward"]);
    expect((screen.getByRole("button", { name: "Create adventure" }) as HTMLButtonElement).disabled).toBe(true);
    type("Title", "The Vault");
    await click("Create adventure");
    await waitFor(() => expect(at()).toBe("/9?scene=100"));
    expect(sent[0]).toMatchObject({ method: "POST", body: { title: "The Vault", scenes: [{ title: "Entrance", purpose: "Entrance" }, {}, {}, {}, {}] } });
    expect(await screen.findByRole("heading", { name: "The Vault" })).toBeTruthy();
  });

  it("is still there after a look at another page", async () => {
    open("/new");
    await click(/Empty/);
    type("Title", "Half done");
    cleanup();
    open("");
    fireEvent.click(await screen.findByRole("link", { name: /New adventure\s*Not saved yet/ }));
    expect(((await screen.findByLabelText("Title")) as HTMLInputElement).value).toBe("Half done");
  });
});
