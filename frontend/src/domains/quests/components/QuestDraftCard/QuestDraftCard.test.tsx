// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { inCampaign } from "../../../../lib/inCampaign";
import { parseQuestDraft, putQuestInChat, useQuestInbox } from "../../model/assistantDraft";
import { emptyQuest, type Quest } from "../../model/types";
import { QuestDraftCard } from "./QuestDraftCard";

const saveQuest = vi.fn();
let quests: Quest[] = [];
vi.mock("../../api/quests", () => ({
  questsKey: (campaignId: string) => ["quests", campaignId],
  saveQuest: (...args: unknown[]) => saveQuest(...args),
  useQuests: () => ({ data: quests }),
}));

afterEach(cleanup);

const bell: Quest = { ...emptyQuest("inprogress"), id: "4", title: "The Drowned Bell" };

function show(args: object, props: Partial<Parameters<typeof QuestDraftCard>[0]> = {}) {
  const parsed = parseQuestDraft(args, (label) => (label === "S1" ? "Paal.pdf, p. 4" : undefined));
  if ("error" in parsed) throw new Error(parsed.error);
  putQuestInChat(parsed, "c1", "57", "call_1");
  return render(
    <QueryClientProvider client={new QueryClient()}>
      {inCampaign(<QuestDraftCard campaignId="c1" origin="57/call_1" people={[{ id: "9", name: "Selma Varde" }]} onShowForm={() => {}} onLeave={() => {}} {...props} />)}
    </QueryClientProvider>,
  );
}

describe("QuestDraftCard", () => {
  beforeEach(() => {
    useQuestInbox.setState({ chat: {}, created: {}, incoming: null, unsaved: false });
    saveQuest.mockReset();
    quests = [bell];
  });

  it("shows every filled field with its source or an idea mark", () => {
    show({ title: "Find the clapper", parentTitle: "The Drowned Bell", summary: "Dive for it.", stepsTotal: 2, sources: { title: ["S1"] } });
    expect(screen.getByRole("heading", { name: "Find the clapper" })).toBeTruthy();
    expect(screen.getByText("Draft subquest · not saved")).toBeTruthy();
    expect(screen.getByText("Title from Paal.pdf, p. 4")).toBeTruthy();
    expect(screen.getByText("Dive for it.")).toBeTruthy();
    expect(screen.getByRole("img", { name: "0 of 2 steps" })).toBeTruthy();
    expect(screen.getAllByText("✦ Idea, not from your material")).toHaveLength(3);
  });

  it("creates the quest through the ordinary create call, under its parent and giver, only on click", async () => {
    saveQuest.mockImplementation(async (_campaign: string, _id: null, draft: Quest) => {
      const saved = { ...draft, id: "7" };
      quests = [bell, saved];
      return saved;
    });
    const view = show({ title: "Find the clapper", parentTitle: "The Drowned Bell", giverName: "selma varde" });
    expect(saveQuest).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Create Find the clapper" }));
    await vi.waitFor(() => expect(useQuestInbox.getState().created["57/call_1"]).toBe("7"));
    expect(saveQuest).toHaveBeenCalledWith("c1", null, expect.objectContaining({ title: "Find the clapper", parentId: "4", giverId: "9", notes: "" }));
    view.rerender(
      <QueryClientProvider client={new QueryClient()}>
        {inCampaign(<QuestDraftCard campaignId="c1" origin="57/call_1" people={[]} onShowForm={() => {}} onLeave={() => {}} />)}
      </QueryClientProvider>,
    );
    expect(screen.getByRole("article", { name: "Created Find the clapper" })).toBeTruthy();
  });

  it("says when a named parent or giver is not in the campaign", () => {
    show({ title: "Find the clapper", parentTitle: "The Lost Bell", giverName: "Tobias" });
    expect(screen.getByText(/No quest in your log is called “The Lost Bell”/)).toBeTruthy();
    expect(screen.getByText(/Tobias isn’t in your cast/)).toBeTruthy();
  });

  it("opens the draft on the Quest Log, but never over unsaved writing", () => {
    const onShowForm = vi.fn();
    useQuestInbox.setState({ unsaved: true });
    show({ title: "Find the clapper" }, { onShowForm });
    fireEvent.click(screen.getByRole("button", { name: "Edit on page" }));
    expect(screen.getByRole("alert").textContent).toMatch(/Save or discard/);
    expect(onShowForm).not.toHaveBeenCalled();
    useQuestInbox.setState({ unsaved: false });
    fireEvent.click(screen.getByRole("button", { name: "Edit on page" }));
    expect(onShowForm).toHaveBeenCalled();
    expect(useQuestInbox.getState().incoming).toMatchObject({ campaignId: "c1", origin: "57/call_1", draft: { title: "Find the clapper" } });
  });

  it("discards without saving", () => {
    show({ title: "Find the clapper" });
    fireEvent.click(screen.getByRole("button", { name: "Discard" }));
    expect(useQuestInbox.getState().chat).toEqual({});
    expect(saveQuest).not.toHaveBeenCalled();
  });
});
