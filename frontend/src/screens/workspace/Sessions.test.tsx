// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { inCampaign } from "../../lib/inCampaign";
import { assistantTools } from "../../app/assistantTools";
import type { Campaign } from "../../domains/campaign";
import { SessionCard, anyUnsaved, dropChatDrafts, hasChatDraft, resetSessions, useReplySessions, useSessionStore } from "../../domains/sessions";
import { ApiError } from "../../lib/api";
import { Sessions } from "./Sessions";

const api = vi.hoisted(() => ({ apiFetch: vi.fn(), apiBlob: vi.fn() }));
vi.mock("../../lib/api", () => ({ ...api, ApiError: class extends Error { constructor(_status: number, message: string) { super(message); } } }));

const dto = (id: number, title: string, playedOn: string, extra: object = {}) => ({ id, title, playedOn, duration: null, tags: [], summary: null, log: null, ...extra });
type Dto = ReturnType<typeof dto>;

let rows: Dto[];
/** What the server answers a summary request with. */
let drafted: () => Promise<unknown>;
const PARTS = [
  { text: "They beat three wights.", sources: [{ number: 1, text: "Three wights." }] },
  { text: "Open on the stair.", sources: [] },
];
const writes = () => api.apiFetch.mock.calls.filter(([, init]) => init?.method);
const body = (call = writes().at(-1)!) => JSON.parse(String(call[1].body));

beforeEach(() => {
  resetSessions();
  drafted = async () => ({ parts: PARTS });
  rows = [
    dto(2, "The Vaults Below", "2026-07-05", { log: "Three wights.", duration: "3h 40m", tags: ["Combat"] }),
    dto(1, "Smoke over Riverside", "2026-06-28", { summary: "A fire at Ansel's shop." }),
  ];
  api.apiFetch.mockReset();
  api.apiFetch.mockImplementation(async (path: string, init?: RequestInit) => {
    if (path.endsWith("/summary-draft")) return { status: 200, data: await drafted() };
    const id = Number(path.split("/sessions/")[1]);
    if (init?.method === "DELETE") {
      rows = rows.filter((row) => row.id !== id);
      return { status: 204, data: undefined };
    }
    if (init?.method) {
      const sent = JSON.parse(String(init.body));
      const row = id ? { ...rows.find((one) => one.id === id)!, ...sent } : { id: 9, ...sent };
      rows = [...rows.filter((one) => one.id !== row.id), row].sort((a, b) => b.playedOn.localeCompare(a.playedOn));
      return { status: 200, data: row };
    }
    return { status: 200, data: rows };
  });
});
afterEach(cleanup);

function Cards() {
  return useReplySessions("57").map((origin) => <SessionCard key={origin} campaignId="c1" origin={origin} onShow={() => {}} onLeave={() => {}} />);
}

const show = (at = "sessions") =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      {inCampaign((record) => (
        <>
          <Sessions campaign={{ id: "c1" } as Campaign} record={record} />
          <Cards />
        </>
      ), at)}
    </QueryClientProvider>,
  );

const tool = (name: string, args: object, showPage?: () => void) => assistantTools("c1", showPage)({ id: "call_1", name, args: JSON.stringify(args), messageId: "57" }, []);
const field = (page: HTMLElement, label: string) => within(page).getByLabelText(label) as HTMLTextAreaElement;

describe("Sessions", () => {
  it("opens the newest session, with the others a tap away", async () => {
    show();
    const page = await screen.findByRole("region", { name: "The Vaults Below" });
    expect(field(page, "Log").value).toBe("Three wights.");
    const strip = screen.getByRole("navigation", { name: "All sessions" });
    expect(within(strip).getAllByRole("link").map((button) => button.textContent)).toEqual([
      "5JulThe Vaults Below5 July 2026No summary yet",
      "28JunSmoke over Riverside28 June 2026Summary saved",
    ]);
    fireEvent.click(within(strip).getByRole("link", { name: /Smoke/ }));
    expect(field(screen.getByRole("region", { name: "Smoke over Riverside" }), "Summary").value).toBe("A fire at Ansel's shop.");
  });

  it("saves only at the click, and clears a blanked field", async () => {
    show();
    const page = await screen.findByRole("region", { name: "The Vaults Below" });
    fireEvent.change(field(page, "Log"), { target: { value: "Four wights." } });
    fireEvent.change(field(page, "Length"), { target: { value: "" } });
    expect(writes()).toEqual([]);
    fireEvent.click(within(page).getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(anyUnsaved()).toBe(false));
    expect(writes().map(([path, init]) => [path, init.method])).toEqual([["/campaigns/c1/sessions/2", "PATCH"]]);
    expect(body()).toEqual({ title: "The Vaults Below", playedOn: "2026-07-05", duration: null, tags: ["Combat"], summary: null, log: "Four wights." });
  });

  it("keeps unsaved writing through another click and through leaving the page", async () => {
    const view = show();
    const page = await screen.findByRole("region", { name: "The Vaults Below" });
    fireEvent.change(field(page, "Log"), { target: { value: "Half written" } });
    fireEvent.click(screen.getByRole("link", { name: /Smoke/ }));
    expect(screen.getByRole("status").textContent).toBe("Save or discard this session first.");
    fireEvent.click(screen.getByRole("link", { name: "New session" }));
    expect(screen.getByRole("region", { name: "The Vaults Below" })).toBeTruthy();
    view.unmount();
    show();
    expect(field(await screen.findByRole("region", { name: "The Vaults Below" }), "Log").value).toBe("Half written");
  });

  it("keeps typing done while a save is on its way", async () => {
    show();
    const page = await screen.findByRole("region", { name: "The Vaults Below" });
    fireEvent.change(field(page, "Log"), { target: { value: "One" } });
    fireEvent.click(within(page).getByRole("button", { name: "Save changes" }));
    fireEvent.change(field(page, "Log"), { target: { value: "One, two" } });
    await waitFor(() => expect(rows.find((row) => row.id === 2)).toMatchObject({ log: "One" }));
    await waitFor(() => expect((within(page).getByRole("button", { name: "Save changes" }) as HTMLButtonElement).disabled).toBe(false));
    expect(field(page, "Log").value).toBe("One, two");
    expect(anyUnsaved()).toBe(true);
  });

  it("creates a session, and deletes one after asking", async () => {
    show();
    await screen.findByRole("region", { name: "The Vaults Below" });
    fireEvent.click(screen.getByRole("link", { name: "New session" }));
    const fresh = screen.getByRole("region", { name: "New session" });
    expect((within(fresh).getByRole("button", { name: "Create session" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(field(fresh, "Title"), { target: { value: "Down the Stair" } });
    fireEvent.change(field(fresh, "Played on"), { target: { value: "2026-07-12" } });
    fireEvent.click(within(fresh).getByRole("button", { name: "Create session" }));
    const saved = await screen.findByRole("region", { name: "Down the Stair" });
    fireEvent.click(within(saved).getByRole("button", { name: "More" }));
    fireEvent.click(within(saved).getByRole("button", { name: "Delete session" }));
    expect(writes()).toHaveLength(1);
    fireEvent.click(within(saved).getByRole("button", { name: "Delete" }));
    expect(await screen.findByRole("region", { name: "The Vaults Below" })).toBeTruthy();
    expect(writes().at(-1)![1].method).toBe("DELETE");
  });

  it("offers to create a session again when it was deleted while being written", async () => {
    show();
    const page = await screen.findByRole("region", { name: "The Vaults Below" });
    fireEvent.change(field(page, "Log"), { target: { value: "Kept" } });
    cleanup();
    rows = rows.filter((row) => row.id !== 2);
    show();
    expect(await screen.findByText(/This session was deleted/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Create session" }));
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0].slice(0, 1).concat(writes()[0][1].method)).toEqual(["/campaigns/c1/sessions", "POST"]);
    expect(body().log).toBe("Kept");
  });
});

describe("Sessions from the chat (ADR-0037, BND-007)", () => {
  it("drafts a log as a card and creates it only at the click", async () => {
    show();
    await screen.findByRole("region", { name: "The Vaults Below" });
    expect(await tool("open_session_draft", { title: "Down the Stair", playedOn: "2026-07-12", log: "The Court waited.", sources: { log: ["GM"] } })).toEqual({ text: "Drafted Down the Stair.", failed: false });
    const card = await screen.findByRole("article", { name: "Draft of Down the Stair" });
    expect(card.textContent).toContain("From your message");
    expect(card.textContent).toContain("Title is an idea");
    expect(writes()).toEqual([]);
    fireEvent.click(within(card).getByRole("button", { name: "Create session" }));
    expect(await screen.findByRole("article", { name: "Created Down the Stair" })).toBeTruthy();
    expect(body()).toMatchObject({ title: "Down the Stair", playedOn: "2026-07-12", log: "The Court waited." });
  });

  it("edits a draft on the page, and creates it once whichever button is used", async () => {
    show();
    await screen.findByRole("region", { name: "The Vaults Below" });
    await tool("open_session_draft", { title: "Down the Stair", log: "The Court waited." });
    fireEvent.click(await screen.findByRole("button", { name: "Edit on page" }));
    const page = screen.getByRole("region", { name: "New session" });
    fireEvent.change(field(page, "Log"), { target: { value: "The Court fled." } });
    fireEvent.click(within(screen.getByRole("article")).getByRole("button", { name: "Create session" }));
    expect(await screen.findByRole("article", { name: "Created Down the Stair" })).toBeTruthy();
    expect(writes()).toHaveLength(1);
    expect(body().log).toBe("The Court fled.");
    expect(screen.queryByRole("region", { name: "New session" })).toBeNull();
  });

  it("opens the session it was asked for", async () => {
    show();
    await screen.findByRole("region", { name: "The Vaults Below" });
    const showPage = vi.fn();
    expect(await tool("open_session", { sessionId: 1 }, showPage)).toEqual({ text: "Opened Smoke over Riverside.", failed: false });
    expect(showPage).toHaveBeenCalledWith("sessions/1");
    expect(await screen.findByRole("region", { name: "Smoke over Riverside" })).toBeTruthy();
    expect(await tool("open_session", { sessionId: 77 })).toMatchObject({ failed: true });
  });

  it("fills changes in unsaved, to save or undo", async () => {
    show();
    await screen.findByRole("region", { name: "The Vaults Below" });
    await tool("edit_session_draft", { addToLog: "Ilsa kept a ring.", sources: { addToLog: ["GM"] } });
    const page = screen.getByRole("region", { name: "The Vaults Below" });
    await waitFor(() => expect(field(page, "Log").value).toBe("Three wights.\n\nIlsa kept a ring."));
    expect(writes()).toEqual([]);

    const card = screen.getByRole("article", { name: "Changes to The Vaults Below" });
    fireEvent.click(within(card).getByRole("button", { name: "Undo" }));
    await waitFor(() => expect(field(page, "Log").value).toBe("Three wights."));
    expect(card.textContent).toContain("Not kept");

    await tool("edit_session_draft", { sessionId: 2, addToLog: "Ilsa kept a ring." });
    fireEvent.click(await within(card).findByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(card.textContent).toContain("✓ Saved"));
    expect(body().log).toBe("Three wights.\n\nIlsa kept a ring.");
  });

  it("never acts over unsaved writing", async () => {
    show();
    const page = await screen.findByRole("region", { name: "The Vaults Below" });
    fireEvent.change(field(page, "Log"), { target: { value: "Mine" } });
    const before = useSessionStore.getState();
    for (const [name, args] of [
      ["open_session", { sessionId: 1 }],
      ["edit_session_draft", { sessionId: 1, addToLog: "x" }],
      ["edit_session_draft", { addToLog: "x" }],
    ] as const) {
      expect(await tool(name, args)).toMatchObject({ failed: true, text: expect.stringContaining("unsaved writing") });
    }
    expect(useSessionStore.getState()).toBe(before);
    // A draft only adds a card; opening it on the page waits.
    await tool("open_session_draft", { title: "Next", log: "x" });
    fireEvent.click(await screen.findByRole("button", { name: "Edit on page" }));
    expect(screen.getByRole("alert").textContent).toMatch(/Save or discard/);
    expect(field(page, "Log").value).toBe("Mine");
  });

  it("counts a draft card in the chat as unsaved until it is created, discarded or dropped", async () => {
    show();
    await screen.findByRole("region", { name: "The Vaults Below" });
    await tool("open_session_draft", { title: "Next", log: "x" });
    expect([anyUnsaved(), hasChatDraft("c1"), hasChatDraft("c2")]).toEqual([true, true, false]);
    dropChatDrafts("c2");
    fireEvent.click(await screen.findByRole("button", { name: "Edit on page" }));
    // On the page it outlives the conversation it came from.
    expect(hasChatDraft("c1")).toBe(false);
    dropChatDrafts("c1");
    expect(field(screen.getByRole("region", { name: "New session" }), "Log").value).toBe("x");
    fireEvent.click(screen.getByRole("button", { name: "Discard" }));
    await waitFor(() => expect(hasChatDraft("c1")).toBe(true));
    fireEvent.click(screen.getByRole("button", { name: "Discard" }));
    expect(anyUnsaved()).toBe(false);
  });

  it("won't undo over what the GM added since", async () => {
    show();
    const page = await screen.findByRole("region", { name: "The Vaults Below" });
    await tool("edit_session_draft", { addToLog: "Ilsa kept a ring." });
    await waitFor(() => expect(field(page, "Log").value).toContain("ring"));
    fireEvent.change(field(page, "Log"), { target: { value: "Three wights. And more of mine" } });
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(screen.getByRole("alert").textContent).toMatch(/written more since/);
    expect(field(page, "Log").value).toBe("Three wights. And more of mine");
  });

  it("drafts a summary from the saved log, and saves its facts only at the click", async () => {
    show();
    const page = await screen.findByRole("region", { name: "The Vaults Below" });
    fireEvent.click(within(page).getByRole("button", { name: "Summarise the log" }));
    expect(within(page).getByText(/reading the whole log/)).toBeTruthy();
    const draft = await within(page).findByRole("group", { name: "Drafted summary" });
    expect(draft.textContent).toContain("Idea, not from your log");
    expect(rows.find((row) => row.id === 2)!.summary).toBeNull();
    expect(anyUnsaved()).toBe(true);

    // A citation shows its line in the log.
    fireEvent.click(within(draft).getByRole("button", { name: "Show line 1 in the log" }));
    const log = field(page, "Log");
    expect(document.activeElement).toBe(log);
    expect(log.value.slice(log.selectionStart, log.selectionEnd)).toBe("Three wights.");

    fireEvent.click(within(page).getByRole("button", { name: "Save summary" }));
    await waitFor(() => expect(field(page, "Summary").value).toBe("They beat three wights."));
    // The summary alone: no other field goes along.
    expect(body()).toEqual({ summary: "They beat three wights." });
    expect(anyUnsaved()).toBe(false);
  });

  it("moves a drafted summary into the field to edit, unsaved", async () => {
    show();
    const page = await screen.findByRole("region", { name: "The Vaults Below" });
    fireEvent.click(within(page).getByRole("button", { name: "Summarise the log" }));
    fireEvent.click(await within(page).findByRole("button", { name: "Edit" }));
    expect(field(page, "Summary").value).toBe("They beat three wights.");
    // Quillbert reads the saved log, so it waits for the GM's save.
    expect((within(page).getByRole("button", { name: "Summarise the log" }) as HTMLButtonElement).disabled).toBe(true);
    expect(writes().every(([path]) => path.endsWith("/summary-draft"))).toBe(true);
  });

  it("says why a summary could not be drafted, and keeps the field", async () => {
    drafted = async () => {
      throw new ApiError(400, "This log is too long.");
    };
    show();
    const page = await screen.findByRole("region", { name: "The Vaults Below" });
    fireEvent.click(within(page).getByRole("button", { name: "Summarise the log" }));
    expect((await within(page).findByRole("alert")).textContent).toBe("This log is too long.");
    expect(field(page, "Summary")).toBeTruthy();
  });

  it("starts a summary from the chat, but never over unsaved writing", async () => {
    show();
    const page = await screen.findByRole("region", { name: "The Vaults Below" });
    const showPage = vi.fn();
    expect(await tool("summarise_session", { sessionId: 1 }, showPage)).toMatchObject({ failed: true, text: expect.stringContaining("no log") });
    fireEvent.change(field(page, "Log"), { target: { value: "Mine" } });
    expect(await tool("summarise_session", { sessionId: 2 }, showPage)).toMatchObject({ failed: true, text: expect.stringContaining("unsaved writing") });
    expect(writes()).toEqual([]);
    expect(showPage).not.toHaveBeenCalled();
    fireEvent.click(within(page).getByRole("button", { name: "Discard" }));

    expect(await tool("summarise_session", { sessionId: 2 }, showPage)).toMatchObject({ failed: false });
    expect(showPage).toHaveBeenCalledWith("sessions/2");
    expect(await within(page).findByRole("group", { name: "Drafted summary" })).toBeTruthy();
    expect(writes().map(([path]) => path)).toEqual(["/campaigns/c1/sessions/2/summary-draft"]);
  });
});
