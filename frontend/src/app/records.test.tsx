// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createBrowserRouter, RouterProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAuthStore } from "../domains/auth";
import { offerDraft, parseAssistantDraft, useDraftInbox } from "../domains/cast";
import { resetCrucible } from "../domains/crucible";
import { resetSessions } from "../domains/sessions";
import { routes } from "./routes";

// The real pages over a small server: what a GM sees at a record's own address (#317).
vi.mock("../lib/supabase", () => ({ supabase: { auth: { getSession: async () => ({ data: { session: null } }) } } }));
vi.mock("../domains/assistant", async (original) => {
  const Panel = ({ onTool }: { onTool: (call: object, cited: []) => Promise<{ text: string }> }) => {
    const ask = (name: string, args: object) => () => void onTool({ id: "c", name, args: JSON.stringify(args), messageId: "1" }, []);
    return (
      <>
        <button onClick={ask("open_page", { page: "npcs", name: "vespera vale" })}>ask for Vespera</button>
        <button onClick={ask("open_session", { sessionId: 1 })}>ask for session 1</button>
      </>
    );
  };
  return { ...(await original<object>()), AssistantPanel: Panel };
});

const person = (id: number, name: string, isPlayer = false) => ({ id, name, isPlayer, relationship: "ally", role: null, level: null, location: null, tags: [], portraitUrl: null, playerProfile: isPlayer ? {} : null, profile: {}, stats: null });
const session = (id: number, title: string, playedOn: string) => ({ id, title, playedOn, duration: null, tags: [], summary: null, log: null });
const system = { id: "dnd-2014", name: "D&D 2014", crucible: "dnd5e" };
let people: ReturnType<typeof person>[];
let confirm: ReturnType<typeof vi.fn>;

function answer(url: URL, init?: RequestInit): [unknown, number?] {
  const path = url.pathname.replace("/api/v1", "").replace("/campaigns/3/", "");
  if (path === "/campaigns") return [[{ id: "3", name: "Blackmoor", system, tint: "#345", imageUrl: null, sessionCount: 0, lastPlayedAt: null }]];
  if (path === "/systems") return [[system]];
  if (path.endsWith("/sheet")) return [{ detail: "Not found." }, 404];
  if (path === "characters" && init?.method === "POST") {
    const made = { ...person(9, ""), ...JSON.parse(String(init.body)) };
    people = [...people, made];
    return [made, 201];
  }
  if (path === "characters") {
    const { isPlayer, relationship } = Object.fromEntries(url.searchParams);
    const items = people.filter((one) => (isPlayer === undefined || String(one.isPlayer) === isPlayer) && (!relationship || one.relationship === relationship));
    return [{ items, nextCursor: null }];
  }
  const one = /^characters\/(\d+)$/.exec(path);
  if (one) return people.some(({ id }) => id === Number(one[1])) ? [people.find(({ id }) => id === Number(one[1]))] : [{ detail: "Not found." }, 404];
  if (path === "sessions") return [[session(2, "The Vaults", "2026-07-05"), session(1, "Smoke", "2026-06-28")]];
  return [[]];
}

beforeEach(() => {
  people = [person(1, "Vespera Vale"), person(2, "Malrec Thorne"), person(3, "Bram", true)];
  useAuthStore.setState({ ready: true, recovering: false, session: { user: { email: "gm@example.test" } } as never });
  useDraftInbox.setState({ incoming: null, show: null, created: {}, unsaved: false });
  resetSessions();
  resetCrucible();
  confirm = vi.fn(() => true);
  vi.stubGlobal("confirm", confirm);
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }));
  HTMLElement.prototype.scrollIntoView = (() => {}) as typeof HTMLElement.prototype.scrollIntoView;
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    const [body, status = 200] = answer(new URL(url, "http://localhost"), init);
    return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function open(place: string) {
  window.history.pushState(null, "", `/c/3/${place}`);
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <RouterProvider router={createBrowserRouter(routes)} />
    </QueryClientProvider>,
  );
}
const at = () => (window.location.pathname + window.location.search).replace("/c/3/", "");
const back = () => act(() => window.history.back());
const name = () => screen.findByLabelText("Name") as Promise<HTMLInputElement>;

describe("a record's address", () => {
  it("opens the record, and Back returns to the list with its filter", async () => {
    open("npcs?relationship=ally");
    fireEvent.click(await screen.findByRole("link", { name: /Vespera Vale/ }));
    expect((await name()).value).toBe("Vespera Vale");
    expect(at()).toBe("npcs/1");
    expect(screen.getAllByRole("link", { name: "NPCs" }).some((link) => link.getAttribute("href") === "/c/3/npcs?relationship=ally")).toBe(true);
    back();
    await screen.findByRole("link", { name: /Malrec/ });
    expect(at()).toBe("npcs?relationship=ally");
    cleanup();
    open("npcs/2");
    expect((await name()).value).toBe("Malrec Thorne");
  });

  it.each([
    ["npcs/3", "players/3", "Bram"],
    ["players/1", "npcs/1", "Vespera Vale"],
  ])("moves %s to the list it belongs to", async (from, to, who) => {
    open(from);
    await waitFor(() => expect(at()).toBe(to));
    expect((await name()).value).toBe(who);
  });

  it.each([
    ["npcs/99", "/c/3/npcs"],
    ["players/99", "/c/3/players"],
    ["factions/99", "/c/3/factions"],
    ["quests/99", "/c/3/quests"],
    ["regions/99", "/c/3/regions"],
    ["maps/99", "/c/3/maps"],
    ["sessions/99", "/c/3/sessions"],
    ["crucible/99", "/c/3/crucible"],
    ["adventures/99", "/c/3/adventures"],
    ["adventures/check/99", "/c/3/adventures"],
  ])("says %s is not here, with a way to its list", async (place, list) => {
    open(place);
    const alert = await screen.findByText(/is not in this campaign/);
    expect(within(alert.parentElement!).getByRole("link").getAttribute("href")).toBe(list);
  });

  it.each(["npcs/abc", "npcs/1/nope", "quests/1/talks", "npcs/new/talks", "mindmap/1", "adventures/check/new", "adventures/1/talks"])("knows no page at %s", async (place) => {
    open(place);
    expect(await screen.findByRole("heading", { name: "Page not found" })).toBeTruthy();
  });

  it("opens an NPC's talks", async () => {
    open("npcs/1/talks");
    expect((await screen.findByRole("tab", { name: "Talks" })).getAttribute("aria-selected")).toBe("true");
  });
});

describe("a new record", () => {
  it("takes its own address once saved, and Back does not reopen the form", async () => {
    open("npcs");
    fireEvent.click(await screen.findByRole("link", { name: "Add NPC" }));
    fireEvent.change(await name(), { target: { value: "Selma" } });
    fireEvent.click(screen.getByRole("button", { name: /^Create/ }));
    await waitFor(() => expect(at()).toBe("npcs/9"));
    expect((await name()).value).toBe("Selma");
    expect(confirm).not.toHaveBeenCalled();
    back();
    await screen.findByRole("link", { name: /Selma/ });
    expect(at()).toBe("npcs");
  });

  it("opens a draft from the chat, and has it again after another page", async () => {
    const draft = parseAssistantDraft({ name: "Selma Varde" }, () => undefined);
    if ("error" in draft) throw new Error(draft.error);
    open("npcs");
    await screen.findByRole("link", { name: "Add NPC" });
    offerDraft(draft, "3");
    cleanup();
    open("npcs/new");
    expect((await name()).value).toBe("Selma Varde");
    fireEvent.click(screen.getAllByRole("link", { name: "Quest Log" })[0]);
    await waitFor(() => expect(at()).toBe("quests"));
    back();
    expect((await name()).value).toBe("Selma Varde");
  });
});

describe("a page that keeps its writing", () => {
  it("follows its address, and leads back to the unsaved session", async () => {
    open("sessions/1");
    fireEvent.change(await screen.findByLabelText("Log"), { target: { value: "Half written" } });
    fireEvent.click(screen.getByRole("link", { name: /The Vaults/ }));
    expect((await screen.findByRole("status")).textContent).toBe("Save or discard this session first.");
    await waitFor(() => expect(at()).toBe("sessions/1"));
    expect((screen.getByLabelText("Log") as HTMLTextAreaElement).value).toBe("Half written");
    expect(confirm).not.toHaveBeenCalled();
  });

  it("starts a new encounter at its own address, and leaves it for the list", async () => {
    open("crucible");
    fireEvent.click(await screen.findByRole("link", { name: "New encounter" }));
    await screen.findByLabelText("Encounter name");
    expect(at()).toBe("crucible/new");
    back();
    await screen.findByRole("link", { name: "New encounter" });
    expect(at()).toBe("crucible");
  });
});

describe("Quillbert", () => {
  it("goes to a record's address, found by name", async () => {
    open("quests");
    await screen.findByRole("link", { name: "New quest" });
    fireEvent.click(screen.getByText("ask for Vespera"));
    expect((await name()).value).toBe("Vespera Vale");
    expect(at()).toBe("npcs/1");
    fireEvent.click(screen.getByText("ask for session 1"));
    expect(await screen.findByRole("region", { name: "Smoke" })).toBeTruthy();
    expect(at()).toBe("sessions/1");
  });

  it("never leaves unsaved writing, and does not ask the GM", async () => {
    open("npcs/2");
    fireEvent.change(await name(), { target: { value: "Malrec T." } });
    fireEvent.click(screen.getByText("ask for Vespera"));
    await act(() => new Promise((done) => setTimeout(done, 50)));
    expect(at()).toBe("npcs/2");
    expect((await name()).value).toBe("Malrec T.");
    expect(confirm).not.toHaveBeenCalled();
  });
});
