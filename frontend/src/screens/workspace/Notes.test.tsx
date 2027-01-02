// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createMemoryRouter, RouterProvider, useParams } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { assistantTools } from "../../app/assistantTools";
import { leavingLosesWork, screenView } from "../../lib/screenView";
import { Documents } from "./Documents";

const campaign = { id: "3", name: "Ashfall", system: "D&D" } as Parameters<typeof Documents>[0]["campaign"];
const row = (id: number, title: string | null, filename: string) => ({ id, title, filename, kind: "DOC", pageCount: null, meta: "1 KB", status: "indexed", progress: 100, error: null, systems: [] });
let notes: Record<number, { title: string; text: string }>;
let sent: [string, string, unknown][];
let refuse: string | null;
let go: (place: string) => Promise<void>;

const note = (id: number) => ({ ...row(id, notes[id].title, "note.md"), text: notes[id].text, savedAt: "2026-07-05T10:00:00Z" });

beforeEach(() => {
  notes = { 20: { title: "The bell", text: "It is cracked." }, 21: { title: "The ferryman", text: "He is blind." } };
  sent = [];
  refuse = null;
  vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => {
    const path = String(url).replace("/api/v1", "");
    const method = init.method ?? "GET";
    const body = typeof init.body === "string" ? JSON.parse(init.body) : undefined;
    if (method !== "GET") sent.push([method, path, body]);
    const answer = (data: unknown, status = 200) => new Response(status === 204 ? null : JSON.stringify(data), { status });
    const id = Number(path.split("/").at(-1));
    if (path === "/campaigns/3/documents") return answer([row(7, null, "Rules.pdf"), ...Object.keys(notes).map((key) => row(Number(key), notes[Number(key)].title, "note.md"))]);
    if (path === "/library/documents" || path === "/systems") return answer([]);
    if (method === "DELETE") {
      delete notes[id];
      return answer(null, 204);
    }
    if (method === "PUT") {
      if (refuse) return answer({ detail: refuse }, 409);
      delete notes[id];
      notes[id + 10] = body;
      return answer(note(id + 10));
    }
    return notes[id] ? answer(note(id)) : answer({ detail: "note not found" }, 404);
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function Page() {
  const { record = null } = useParams();
  return <Documents campaign={campaign} record={record} checking={false} />;
}

function show(place: string) {
  const router = createMemoryRouter([{ path: "/c/:campaignId/documents/:record?", element: <Page /> }], { initialEntries: [`/c/3/${place}`] });
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  go = (to) => act(() => router.navigate(`/c/3/${to}`));
}

const field = (name: string) => screen.findByRole("textbox", { name }) as Promise<HTMLTextAreaElement>;
const tool = (args: object) => act(async () => assistantTools("3", (place) => void go(place))({ id: "c1", name: "edit_note", args: JSON.stringify({ language: "English", ...args }), messageId: "57" }, []));

describe("the Notes tab", () => {
  it("lists the notes by title, newest first, apart from the uploaded files", async () => {
    show("documents");
    expect(await screen.findByText("Rules.pdf")).toBeTruthy();
    expect(screen.queryByText("The bell")).toBeNull();

    fireEvent.click(screen.getByRole("tab", { name: "Notes" }));
    const links = await screen.findAllByRole("link");
    expect(links.map((link) => [link.textContent, link.getAttribute("href")])).toEqual([
      ["The ferryman", "/c/3/documents/21"],
      ["The bell", "/c/3/documents/20"],
    ]);
    expect(screen.queryByText("Rules.pdf")).toBeNull();
    expect(screen.queryByRole("button", { name: /Upload|plot holes/ })).toBeNull();
    expect(screenView()).toEqual({ page: "documents", filter: "notes" });
  });
});

describe("a note's page", () => {
  it("shows the whole text, and saves a change as the new version", async () => {
    show("documents/20");
    const text = await field("Note");
    expect(text.value).toBe("It is cracked.");
    expect(screen.queryByRole("button", { name: "Save changes" })).toBeNull();
    expect(screenView()).toEqual({ page: "documents", recordId: "20", unsaved: false });

    fireEvent.change(text, { target: { value: "It is whole." } });
    expect(leavingLosesWork()).toBe(true);
    expect(sent).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(screenView()).toEqual({ page: "documents", recordId: "30", unsaved: false }));
    expect(sent).toEqual([["PUT", "/campaigns/3/notes/20", { title: "The bell", text: "It is whole." }]]);
    expect((await field("Note")).value).toBe("It is whole.");
  });

  it("keeps the writing when the save is refused, and Discard brings the saved text back", async () => {
    refuse = "“Another” already says exactly this";
    show("documents/20");
    fireEvent.change(await field("Title"), { target: { value: "Another" } });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    expect((await screen.findByRole("alert")).textContent).toContain(refuse);
    expect((await field("Title")).value).toBe("Another");
    fireEvent.change(await field("Title"), { target: { value: " " } });
    expect(screen.getByRole("button", { name: "Save changes" })).toHaveProperty("disabled", true);
    fireEvent.click(screen.getByRole("button", { name: "Discard" }));
    expect((await field("Title")).value).toBe("The bell");
  });

  it("is deleted only after a second click, and leads back to the notes", async () => {
    show("documents/20");
    await field("Note");
    fireEvent.click(screen.getByRole("button", { name: "More" }));
    fireEvent.click(screen.getByRole("button", { name: "Delete note" }));
    expect(sent).toEqual([]);
    fireEvent.click(within(screen.getByRole("group", { name: "Delete this note?" })).getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(screen.queryByText("The bell")).toBeNull());
    expect(sent).toEqual([["DELETE", "/campaigns/3/documents/20", undefined]]);
    expect(await screen.findByText("The ferryman")).toBeTruthy();
  });
});

describe("edit_note", () => {
  it("opens the named note with the changes filled in, and saves nothing", async () => {
    show("documents");
    expect(await tool({ note: "the ferryman", addText: "He has a dog." })).toEqual({ text: "Changed The ferryman on its page. Not saved yet.", failed: false });
    expect((await field("Note")).value).toBe("He is blind.\n\nHe has a dog.");
    expect(screen.getByText(/^Quillbert changed this/)).toBeTruthy();
    expect(sent).toEqual([]);

    // Left without saving, the changes do not come back.
    await go("documents?shelf=notes");
    await go("documents/21");
    expect((await field("Note")).value).toBe("He is blind.");
  });

  it("means the open note when it names none, and refuses over unsaved writing", async () => {
    show("documents/20");
    await field("Note");
    expect(await tool({ replace: [{ old: "cracked", new: "silver" }] })).toMatchObject({ failed: false });
    expect((await field("Note")).value).toBe("It is silver.");
    expect(await tool({ addText: "More." })).toMatchObject({ failed: true, text: expect.stringContaining("unsaved") });
    expect((await field("Note")).value).toBe("It is silver.");
  });

  it.each([
    ["no note is open", { addText: "x" }, /No note is open/],
    ["nobody has that title", { note: "Lost", addText: "x" }, /No note named Lost/],
    ["it names an uploaded file", { note: "Rules", addText: "x" }, /No note named Rules/],
    ["the words are not there", { note: "The bell", replace: [{ old: "golden", new: "x" }] }, /doesn’t say “golden”/],
  ])("changes nothing when %s", async (_, args, says) => {
    show("documents");
    await screen.findByText("Rules.pdf");
    expect(await tool(args)).toMatchObject({ failed: true, text: expect.stringMatching(says) });
    expect(screen.getByText("Rules.pdf")).toBeTruthy();
  });
});
