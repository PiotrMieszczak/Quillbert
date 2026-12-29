// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createMemoryRouter, RouterProvider, useParams } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { clearAdventureDrafts, resetChecks, resetDesks } from "../../domains/adventure";
import type { Campaign } from "../../domains/campaign";
import { Adventures } from "./Adventures";

vi.mock("../../lib/supabase", () => ({ supabase: { auth: { getSession: async () => ({ data: { session: null } }) } } }));

const at = (page: number) => ({ pageFrom: page, pageTo: page, heading: null });
const hole = (problem: string, idea: string | null, scene: number) => ({ kind: "motive", problem, quotes: [{ text: "He came.", ...at(2) }], idea, scene });
const review = (documentId: number) => ({
  documentId,
  filename: "Bell.pdf",
  meta: "",
  scenes: [{ title: "The pier", at: { text: "Fog.", ...at(1) }, start: 12 }],
  hooks: [],
  holes: [hole("Nobody says why he lies.", "He owes a debt.", 0), hole("The key is lost.", "A second key.", 0), hole("Time is short.", null, 0)],
  endings: [],
  ideas: ["A scholar asks."],
});
const outline = {
  title: { text: "The Drowned Bell", at: at(1) },
  ...{ premise: null, background: null, timeline: null, levels: null, place: null, opening: "", isOpeningCut: false, characters: [], factions: [] },
  scenes: [{ title: "The pier", at: at(1), purpose: "", summary: "He lies.", readAloud: "", words: "Fog.", isCut: false }],
};
const lowTide = {
  ...{ id: 9, title: "Low Tide", status: "draft", premise: null, background: null, timeline: null, notes: null, levelRange: null, regionId: null, sourceDocumentId: 70 },
  ...{ endings: [], hooks: [], characters: [], factions: [] },
  scenes: [{ id: 5, title: "The pier", purpose: null, summary: "He lies.", readAloud: null, gmNotes: "Mine.", regionId: null, isOptional: false }],
};
const change = { fixes: [0], part: "summary", scene: 0, title: null, text: "He lies, for he owes a debt." };
const file = (id: number, filename: string) => ({ id, title: null, filename, kind: "PDF", system: null, status: "indexed", pageCount: 4, meta: "", progress: null, error: null });
let made: unknown;
let sent: { method: string; path: string; body: Record<string, unknown> }[];

beforeEach(() => {
  resetChecks();
  resetDesks();
  clearAdventureDrafts();
  sent = [];
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    const { pathname } = new URL(url, "http://localhost");
    const method = init?.method ?? "GET";
    if (method !== "GET") sent.push({ method, path: pathname, body: JSON.parse(String(init?.body)) });
    const id = Number(/documents\/(\d+)/.exec(pathname)?.[1]);
    const body = pathname.endsWith("/review")
      ? review(id)
      : pathname.endsWith("/adventure")
        ? made
        : pathname.endsWith("/campaigns/3/documents")
          ? [file(7, "Bell.pdf"), file(70, "adventure-9-low-tide.md")]
          : pathname.endsWith("/adventures")
            ? [lowTide]
            : pathname.includes("/characters")
              ? { items: [], nextCursor: null }
              : [];
    return new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function check(documentId: number) {
  const Page = () => {
    const [part, id] = (useParams()["*"] ?? "").split("/");
    return <Adventures campaign={{ id: "3", name: "Blackmoor" } as Campaign} record={(part === "check" ? id : part) || null} checking={part === "check"} />;
  };
  const router = createMemoryRouter([{ path: "/c/:campaignId/adventures/*", element: <Page /> }], { initialEntries: [`/c/3/adventures/check/${documentId}`] });
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  fireEvent.click(await screen.findByRole("button", { name: "Check for plot holes" }));
  await screen.findByText(/^3 plot holes found/);
  return router;
}
const press = async (name: string) => fireEvent.click(await screen.findByRole("button", { name }));
const tick = (name: string) => fireEvent.click(screen.getByRole("checkbox", { name }));
const field = (label: string) => screen.getByLabelText<HTMLTextAreaElement>(label);

it("makes a file an adventure with only the ticked fixes, and saves nothing", async () => {
  made = { outline, changes: [change] };
  const router = await check(7);
  // A hole without an idea has nothing to use.
  expect(screen.getAllByRole("checkbox")).toHaveLength(3);
  tick("Use the fix for plot hole 1");
  tick("Use the fix for plot hole 2");
  tick("Use the fix for plot hole 2");
  tick("Use hook idea 1");
  await press("Make it an adventure");
  await press("Open the draft");
  const [asked] = sent.filter(({ path }) => path.endsWith("/documents/7/adventure"));
  expect(asked.body).toEqual({ pageFrom: null, pageTo: null, scenes: [{ title: "The pier", start: 12 }], fixes: [{ problem: "Nobody says why he lies.", idea: "He owes a debt." }] });

  expect(router.state.location.pathname).toBe("/c/3/adventures/new");
  expect(field("What happens").value).toBe("He lies, for he owes a debt.");
  expect(screen.getByText("Before the fix")).toBeTruthy();
  expect(screen.getByText("He lies.")).toBeTruthy();
  expect(field("Hook 1").value).toBe("A scholar asks.");
  expect(screen.getAllByText("From your file, page 1").length).toBeGreaterThan(0);
  expect(sent.some(({ path }) => path.endsWith("/adventures"))).toBe(false);
});

it("shows a written adventure's fixes in its form, and names one that was left out", async () => {
  made = { outline: null, changes: [change] };
  const router = await check(70);
  const start = () => screen.getByRole<HTMLButtonElement>("button", { name: "Work the fixes in" });
  expect(start().disabled).toBe(true);
  tick("Use the fix for plot hole 1");
  tick("Use the fix for plot hole 2");
  fireEvent.click(start());
  expect(await screen.findByText(/Not worked in: the fix for plot hole 2\./)).toBeTruthy();
  await press("See the changes");
  expect(router.state.location.pathname + router.state.location.search).toBe("/c/3/adventures/9?scene=5");
  expect(field("What happens").value).toBe("He lies, for he owes a debt.");
  expect(screen.getByDisplayValue("Mine.")).toBeTruthy();
  await press("Undo Quillbert’s changes");
  expect(field("What happens").value).toBe("He lies.");
  expect(sent.some(({ method }) => method === "PATCH")).toBe(false);
});

it("says when it could not be made, and lets the GM try again", async () => {
  made = { error: "Quillbert couldn't make this adventure right now." };
  await check(7);
  await press("Make it an adventure");
  expect((await screen.findByRole("alert")).textContent).toContain("couldn't make this adventure");
  expect(screen.getByRole("button", { name: "Make it an adventure" })).toBeTruthy();
});
