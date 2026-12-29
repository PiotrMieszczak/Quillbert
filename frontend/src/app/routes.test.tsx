// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { createBrowserRouter, RouterProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAuthStore } from "../domains/auth";
import { useDraftInbox } from "../domains/cast";
import { useScreenView } from "../lib/screenView";
import { clearDraftsBetweenCampaigns } from "./campaignDrafts";
import { routes } from "./routes";

const signOut = vi.hoisted(() => vi.fn(async () => undefined));
vi.mock("../lib/supabase", () => ({ supabase: { auth: { getSession: async () => ({ data: { session: null } }) } } }));
vi.mock("../domains/auth", async (original) => ({ ...(await original<object>()), signOut, LoginForm: () => <p>sign-in form</p> }));
// The panel talks to the server; what matters here is that it stays mounted.
vi.mock("../domains/assistant", async (original) => {
  const Panel = ({ onTool }: { onTool: (call: object, cited: []) => Promise<{ text: string }> }) => {
    const [typed, setTyped] = useState("");
    const run = (args: object) => () => void onTool({ id: "c", name: "open_page", args: JSON.stringify(args), messageId: "1" }, []).then(({ text }) => setTyped(text));
    return (
      <>
        <input aria-label="chat" value={typed} onChange={(event) => setTyped(event.target.value)} />
        <button onClick={run({ page: "quests" })}>ask for quests</button>
        <button onClick={run({ page: "settings", tab: "connections" })}>ask for connections</button>
      </>
    );
  };
  return { ...(await original<object>()), AssistantPanel: Panel };
});
/** A page that is unsaved once clicked. A function declaration: the mocks below are hoisted. */
function page(name: string) {
  return function Page() {
    const [unsaved, setUnsaved] = useState(false);
    useScreenView({ page: name, unsaved });
    return <button onClick={() => setUnsaved(true)}>{name} page</button>;
  };
}
vi.mock("../screens/workspace/Npcs", () => ({ Npcs: page("npcs") }));
vi.mock("../screens/workspace/Quests", () => ({ Quests: page("quests") }));
vi.mock("../screens/workspace/Sessions", () => ({ Sessions: page("sessions") }));
vi.mock("../screens/workspace/Documents", () => ({ Documents: page("documents") }));

const system = { id: "dnd-2014", name: "D&D 2014", crucible: "dnd5e" };
const campaigns = [
  { id: "3", name: "Blackmoor", system, tint: "#345", imageUrl: null, sessionCount: 0, lastPlayedAt: null },
  { id: "4", name: "Drinax", system, tint: "#345", imageUrl: null, sessionCount: 0, lastPlayedAt: null },
];
const signedIn = { ready: true, recovering: false, session: { user: { email: "gm@example.test" } } as never };
const confirm = vi.fn(() => true);
let stop: (() => void) | undefined;

function open(at: string) {
  window.history.pushState(null, "", at);
  const router = createBrowserRouter(routes);
  stop = clearDraftsBetweenCampaigns(router);
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return router;
}
const at = () => window.location.pathname;
const rail = (name: string) => screen.getAllByRole("link", { name })[0];

beforeEach(() => {
  useAuthStore.setState(signedIn);
  sessionStorage.clear();
  confirm.mockReset().mockReturnValue(true);
  vi.stubGlobal("confirm", confirm);
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }));
  vi.stubGlobal("fetch", async (url: string) => new Response(JSON.stringify(String(url).endsWith("/campaigns") ? campaigns : []), { status: 200, headers: { "Content-Type": "application/json" } }));
});
afterEach(() => {
  stop?.();
  cleanup();
  vi.unstubAllGlobals();
});

describe("addresses", () => {
  it("opens the page and campaign an address names", async () => {
    open("/c/4/npcs");
    await screen.findByText("npcs page");
    expect(screen.getByText("Drinax")).toBeTruthy();
    expect(document.title).toBe("NPCs · Drinax · Quillbert");
  });

  it.each([
    ["/c/9/npcs", "Campaign not found"],
    ["/c/3/graph", "Page not found"],
    ["/c/3/constructor", "Page not found"],
    ["/c/3/npcs/check/4", "Page not found"],
    ["/c/3/adventures/check/four", "Page not found"],
    ["/c/3/adventures/check", "Page not found"],
    ["/settings/nope", "Page not found"],
    ["/nope", "Page not found"],
  ])("says so when %s leads nowhere", async (address, title) => {
    open(address);
    await screen.findByRole("heading", { name: title });
    expect(screen.getByRole("link", { name: "Go to your campaigns" }).getAttribute("href")).toBe("/campaigns");
  });

  it.each([
    ["/", "/campaigns"],
    ["/login", "/campaigns"],
    ["/#connections", "/settings/connections"],
    ["/settings", "/settings/profile"],
    ["/c/3", "/c/3/documents"],
  ])("sends %s on to %s", async (from, to) => {
    open(from);
    await waitFor(() => expect(at()).toBe(to));
  });

  it("shows sign-in first and then the page asked for, also after Google", async () => {
    useAuthStore.setState({ session: null });
    open("/c/3/npcs");
    expect(screen.getByText("sign-in form")).toBeTruthy();
    act(() => useAuthStore.setState(signedIn));
    await screen.findByText("npcs page");
    cleanup();
    sessionStorage.setItem("qb-return-to", "/c/4/quests");
    open("/");
    await waitFor(() => expect(at()).toBe("/c/4/quests"));
    expect(sessionStorage.getItem("qb-return-to")).toBeNull();
  });

  it("asks for a new password after a reset link, then opens the campaigns", async () => {
    useAuthStore.setState({ recovering: true });
    open("/");
    expect(screen.getByText("sign-in form")).toBeTruthy();
    expect(at()).toBe("/");
    act(() => useAuthStore.setState({ recovering: false }));
    await waitFor(() => expect(at()).toBe("/campaigns"));
  });

  it("changes nothing in the address until the session has been read", () => {
    useAuthStore.setState({ ready: false });
    open("/#access_token=abc");
    expect(window.location.hash).toBe("#access_token=abc");
  });
});

describe("moving between pages", () => {
  it("keeps the chat while the page changes, and Back returns", async () => {
    open("/c/3/npcs");
    await screen.findByText("npcs page");
    fireEvent.change(screen.getByLabelText("chat"), { target: { value: "half a question" } });
    fireEvent.click(rail("Quest Log"));
    await screen.findByText("quests page");
    expect(at()).toBe("/c/3/quests");
    act(() => window.history.back());
    await screen.findByText("npcs page");
    expect((screen.getByLabelText("chat") as HTMLInputElement).value).toBe("half a question");
  });

  it("asks before unsaved writing is lost, by a link and by Back", async () => {
    open("/c/3/quests");
    fireEvent.click((await screen.findAllByRole("link", { name: "NPCs" }))[0]);
    fireEvent.click(await screen.findByText("npcs page"));
    confirm.mockReturnValue(false);
    fireEvent.click(rail("Quest Log"));
    await waitFor(() => expect(confirm).toHaveBeenCalledTimes(1));
    expect(at()).toBe("/c/3/npcs");
    act(() => window.history.back());
    await waitFor(() => expect(confirm).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(at()).toBe("/c/3/npcs"));
    confirm.mockReturnValue(true);
    fireEvent.click(rail("Quest Log"));
    await screen.findByText("quests page");
  });

  it("does not ask on a page that keeps its writing", async () => {
    open("/c/3/sessions");
    fireEvent.click(await screen.findByText("sessions page"));
    fireEvent.click(rail("Quest Log"));
    await screen.findByText("quests page");
    expect(confirm).not.toHaveBeenCalled();
  });

  it("clears one campaign's drafts when another opens, not on the way to Settings", async () => {
    const router = open("/c/3/npcs");
    await screen.findByText("npcs page");
    useDraftInbox.setState({ created: { "57/call_1": "8" } });
    await act(() => router.navigate("/settings/profile"));
    await act(() => router.navigate("/c/3/npcs"));
    expect(useDraftInbox.getState().created).not.toEqual({});
    await act(() => router.navigate("/c/4/npcs"));
    expect(useDraftInbox.getState().created).toEqual({});
  });

  it("signs out to the front door", async () => {
    open("/c/3/npcs");
    fireEvent.click(await screen.findByRole("button", { name: "Sign out" }));
    expect(signOut).toHaveBeenCalled();
    act(() => useAuthStore.setState({ session: null }));
    await waitFor(() => expect(at()).toBe("/login"));
    expect(screen.getByText("sign-in form")).toBeTruthy();
  });
});

describe("Quillbert", () => {
  it("opens a page, or a Settings tab that leads back", async () => {
    open("/c/3/npcs");
    await screen.findByText("npcs page");
    fireEvent.click(screen.getByText("ask for quests"));
    await screen.findByText("quests page");
    expect(at()).toBe("/c/3/quests");
    fireEvent.click(screen.getByText("ask for connections"));
    await waitFor(() => expect(at()).toBe("/settings/connections"));
    expect(screen.getByRole("link", { name: "← Blackmoor" }).getAttribute("href")).toBe("/c/3/quests");
  });

  it("refuses to leave unsaved writing, without asking the GM", async () => {
    open("/c/3/npcs");
    fireEvent.click(await screen.findByText("npcs page"));
    fireEvent.click(screen.getByText("ask for connections"));
    await waitFor(() => expect((screen.getByLabelText("chat") as HTMLInputElement).value).toMatch(/unsaved changes/));
    expect(at()).toBe("/c/3/npcs");
    expect(confirm).not.toHaveBeenCalled();
  });
});
