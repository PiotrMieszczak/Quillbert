// @vitest-environment jsdom
import { render } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useDraftInbox } from "../domains/cast";
import { screenView, screenViewContext, useScreenView, type ScreenView } from "../lib/screenView";
import { assistantTools } from "./assistantTools";

const Page = ({ view }: { view: ScreenView }) => {
  useScreenView(view);
  return null;
};

const characters = [
  { id: 7, name: "Yae", isPlayer: false, relationship: "enemy", role: null, level: null, location: null, tags: [], portraitUrl: null, playerProfile: null },
  { id: 8, name: "Bram", isPlayer: true, relationship: "ally", role: null, level: null, location: null, tags: [], portraitUrl: null, playerProfile: {} },
  { id: 9, name: "Twin", isPlayer: false, relationship: "ally", role: null, level: null, location: null, tags: [], portraitUrl: null, playerProfile: null },
  { id: 10, name: "Twin", isPlayer: false, relationship: "ally", role: null, level: null, location: null, tags: [], portraitUrl: null, playerProfile: null },
];

describe("the open page's view", () => {
  it("sends the page and record id now on screen, and nothing once it is left", () => {
    const { rerender, unmount } = render(<Page view={{ page: "npcs", recordId: "7" }} />);
    const sent = () => screenViewContext().map((entry) => [entry.description, JSON.parse(entry.value)]);
    expect(sent()).toEqual([["screen_view", { page: "npcs", recordId: 7 }]]);
    rerender(<Page view={{ page: "npcs", filter: "ally" }} />);
    expect(sent()).toEqual([["screen_view", { page: "npcs", recordId: null, filter: "ally" }]]);
    unmount();
    expect(screenView()).toBeNull();
    expect(sent()).toEqual([]);
  });

  it("holds the new page's view when one page replaces another", () => {
    const { rerender } = render(<Page key="a" view={{ page: "npcs", recordId: "7" }} />);
    rerender(<Page key="b" view={{ page: "quests" }} />);
    expect(screenView()).toEqual({ page: "quests" });
  });
});

describe("open_page", () => {
  const showView = vi.fn();
  const open = (args: object) => assistantTools("c1", showView)({ id: "c1", name: "open_page", args: JSON.stringify(args), messageId: "57" }, []);

  beforeEach(() => {
    showView.mockClear();
    useDraftInbox.setState({ show: null, unsaved: false });
    vi.stubGlobal("fetch", async (url: string) => {
      const files = (names: string[], from: number, title: string | null = null) => names.map((filename, index) => ({ id: from + index, filename, title, status: "indexed" }));
      if (String(url).includes("/documents")) {
        const body = String(url).includes("/campaigns/") ? files(["note-the-bell.md"], 20, "The bell") : files(["Rules.pdf", "The Bell.pdf"], 30);
        return new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });
      }
      const body = String(url).includes("/characters")
        ? { items: characters, nextCursor: null }
        : String(url).includes("/factions")
          ? [{ id: 4, name: "The Vales", relationship: "neutral" }]
          : [{ id: 5, title: "The Drowned Bell", status: "inprogress", parentQuestId: null, stepsDone: 0, stepsTotal: 0, giverCharacterId: null, regionId: null }];
      return new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });
    });
  });

  it("opens a page, or a record on it by name", async () => {
    expect(await open({ page: "documents" })).toEqual({ text: "Opened Documents.", failed: false });
    expect(await open({ page: "npcs", name: "yae" })).toMatchObject({ failed: false });
    expect(await open({ page: "factions", name: "The Vales" })).toMatchObject({ failed: false });
    expect(await open({ page: "quests", name: "The Drowned Bell" })).toMatchObject({ failed: false });
    expect(showView.mock.calls.flat()).toEqual(["documents", "npcs/7", "factions/4", "quests/5"]);
  });

  it("opens a saved note by its title, the campaign's before the library's", async () => {
    expect(await open({ page: "documents", name: "the bell" })).toMatchObject({ failed: false });
    expect(await open({ page: "documents", name: "Rules.pdf" })).toMatchObject({ failed: false });
    expect(await open({ page: "documents", name: "Lost" })).toMatchObject({ failed: true });
    expect(await open({ page: "notes", name: "note-the-bell.md" })).toMatchObject({ failed: false });
    expect(await open({ page: "notes" })).toEqual({ text: "Opened your notes.", failed: false });
    expect(showView.mock.calls.flat()).toEqual(["documents/20", "documents/30?shelf=library", "documents/20", "documents?shelf=notes"]);
  });

  it("opens a player looked for among the NPCs, and the other way round", async () => {
    expect(await open({ page: "npcs", name: "Bram" })).toMatchObject({ failed: false });
    expect(await open({ page: "players", name: "Yae" })).toMatchObject({ failed: false });
    expect(showView.mock.calls.flat()).toEqual(["players/8", "npcs/7"]);
  });

  it.each([
    ["an unknown page", { page: "admin" }],
    ["a hidden page", { page: "graph" }],
    ["a name nobody has", { page: "npcs", name: "Nobody" }],
    ["a name two records share", { page: "npcs", name: "Twin" }],
  ])("opens nothing for %s", async (_, args) => {
    expect(await open(args)).toMatchObject({ failed: true });
    expect(showView).not.toHaveBeenCalled();
  });

  it("never leaves unsaved changes, except where the page keeps them", async () => {
    const { rerender } = render(<Page view={{ page: "regions", recordId: "1", unsaved: true }} />);
    expect(await open({ page: "documents" })).toMatchObject({ failed: true, text: expect.stringContaining("unsaved") });
    expect(showView).not.toHaveBeenCalled();
    rerender(<Page view={{ page: "sessions", recordId: "1", unsaved: true }} />);
    expect(await open({ page: "documents" })).toMatchObject({ failed: false });
  });
});
