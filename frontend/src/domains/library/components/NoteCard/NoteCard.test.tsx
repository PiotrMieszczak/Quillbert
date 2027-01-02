// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearNotes, putNoteInChat } from "../../model/note";
import { ReplyNotes } from "./NoteCard";

const reply = { id: "57", content: "Idea: the bell is cracked.", citations: [] };
let sent: { method: string; url: string; body?: unknown }[];
let answer: () => Response;

const show = (message: Partial<typeof reply> & { refused?: boolean } = {}) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <ReplyNotes campaignId="c1" message={{ ...reply, ...message }} question="What about the bell?" onLeave={() => {}} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const stored = (status: number) => () => new Response(JSON.stringify({ id: 9, filename: "note-the-bell.md", title: "The bell", text: "x", status: "queued", savedAt: "2027-01-02T10:00:00Z" }), { status });

beforeEach(() => {
  clearNotes();
  sent = [];
  answer = stored(202);
  vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => {
    const method = init.method ?? "GET";
    sent.push({ method, url: String(url), body: typeof init.body === "string" ? JSON.parse(init.body) : undefined });
    return method === "DELETE" ? new Response(null, { status: 204 }) : answer();
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Save to notes", () => {
  it("opens an editable card and saves nothing until Save note", async () => {
    show();
    click("Save to notes");
    const title = screen.getByRole("textbox", { name: "Note title" });
    expect(title).toHaveProperty("value", "What about the bell?");
    expect(document.activeElement).toBe(title);
    expect(screen.getByRole("textbox", { name: "Note text" })).toHaveProperty("value", "the bell is cracked.");
    expect(sent).toEqual([]);

    fireEvent.change(title, { target: { value: "The bell" } });
    click("Save note");
    await screen.findByText("Saved to notes");
    expect(sent[0]).toEqual({ method: "POST", url: "/api/v1/campaigns/c1/notes", body: { title: "The bell", text: "the bell is cracked." } });
    expect(screen.getByRole("link", { name: "View" }).getAttribute("href")).toContain("documents/9");
  });

  it("Undo deletes the document and brings the text back", async () => {
    show();
    click("Save to notes");
    click("Save note");
    await screen.findByText("Saved to notes");
    click("Undo");
    expect(await screen.findByRole("textbox", { name: "Note text" })).toHaveProperty("value", "the bell is cracked.");
    expect(sent.find(({ method }) => method === "DELETE")?.url).toMatch(/\/documents\/9$/);
  });

  it("offers no Undo for a note the campaign already held", async () => {
    answer = stored(200);
    show();
    click("Save to notes");
    click("Save note");
    await screen.findByText("Already in your notes");
    expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
  });

  it("keeps the text when saving fails", async () => {
    answer = () => new Response(JSON.stringify({ detail: "The storage is full." }), { status: 507 });
    show();
    click("Save to notes");
    click("Save note");
    expect((await screen.findByRole("alert")).textContent).toContain("The storage is full.");
    expect(screen.getByRole("textbox", { name: "Note text" })).toHaveProperty("value", "the bell is cracked.");
    await waitFor(() => expect(screen.getByRole("button", { name: "Save note" })).toHaveProperty("disabled", false));
  });

  it("does not save an empty note, and Discard brings the button back", () => {
    show();
    click("Save to notes");
    fireEvent.change(screen.getByRole("textbox", { name: "Note text" }), { target: { value: "  " } });
    expect(screen.getByRole("button", { name: "Save note" })).toHaveProperty("disabled", true);
    click("Discard");
    expect(screen.getByRole("button", { name: "Save to notes" })).toBeTruthy();
  });

  it("is not offered for a refusal or an empty reply, yet shows Quillbert's own note there", () => {
    show({ refused: true });
    expect(screen.queryByRole("button")).toBeNull();
    cleanup();
    putNoteInChat({ title: "The bell", text: "It is cracked." }, "c1", "57", "call-1");
    show({ content: "" });
    expect(screen.getByRole("textbox", { name: "Note title" })).toHaveProperty("value", "The bell");
    expect(document.activeElement).toBe(document.body);
  });
});
