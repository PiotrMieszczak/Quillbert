// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { inCampaign } from "../../../../lib/inCampaign";
import { parseAssistantDraft, putInChat, useDraftInbox } from "../../model/assistantDraft";
import { DraftCard } from "./DraftCard";

const saveCharacter = vi.fn();
vi.mock("../../api/characters", () => ({
  charactersKey: (campaignId: string) => ["cast", "characters", campaignId],
  saveCharacter: (...args: unknown[]) => saveCharacter(...args),
  // The created card reads the saved record; this test stops at Create.
  useCharacter: () => ({ data: undefined }),
  usePortrait: () => ({ data: undefined }),
  usePortraitPrompt: () => ({ data: undefined }),
  generatePortrait: vi.fn(),
  uploadPortrait: vi.fn(),
}));
vi.mock("../../api/sheets", () => ({ useSheet: () => ({ data: undefined }) }));

afterEach(cleanup);

const names: Record<string, string> = { S1: "Paal.pdf, p. 4, “Port Authority”" };

function show(args: object) {
  const parsed = parseAssistantDraft(args, (label) => names[label]);
  if ("error" in parsed) throw new Error(parsed.error);
  putInChat(parsed, "c1", "57", "call_1");
  render(
    <QueryClientProvider client={new QueryClient()}>
      {inCampaign(<DraftCard campaignId="c1" systemId={undefined} origin="57/call_1" onShowForm={() => {}} onLeave={() => {}} />)}
    </QueryClientProvider>,
  );
}

describe("DraftCard", () => {
  beforeEach(() => {
    useDraftInbox.setState({ chat: {}, created: {}, incoming: null, unsaved: false });
    saveCharacter.mockReset();
  });

  it("shows every field with its source or an idea mark, and stats", () => {
    show({
      name: "Selma Varde",
      role: "Port traffic officer",
      bio: "Runs the docks.",
      stats: { characteristics: { STR: 7 } },
      sources: { name: ["S1"], role: ["S1"] },
    });
    expect(screen.getByRole("heading", { name: "Selma Varde" })).toBeTruthy();
    expect(screen.getByText("Port traffic officer")).toBeTruthy();
    expect(screen.getAllByText("From Paal.pdf, p. 4, “Port Authority”")).toHaveLength(1);
    expect(screen.getByText("Runs the docks.")).toBeTruthy();
    expect(screen.getByText("STR 7")).toBeTruthy();
    // Bio, stats (and the relationship default) are ideas: not from the material.
    expect(screen.getAllByText("✦ Idea, not from your material").length).toBeGreaterThanOrEqual(2);
  });

  it("creates the character through the ordinary create call, and only on click", async () => {
    saveCharacter.mockResolvedValue({ id: "9" });
    show({ name: "Selma Varde", portrait: true });
    expect(saveCharacter).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Create Selma Varde" }));
    await vi.waitFor(() => expect(useDraftInbox.getState().created["57/call_1"]).toBe("9"));
    expect(saveCharacter).toHaveBeenCalledWith("c1", null, expect.objectContaining({ name: "Selma Varde" }));
    expect(useDraftInbox.getState().chat["57/call_1"]).toBeUndefined();
    // The created card opens the portrait generator for it.
    expect(useDraftInbox.getState().portraitAsked["57/call_1"]).toBe(true);
  });

  it("discards without saving", () => {
    show({ name: "Selma Varde" });
    fireEvent.click(screen.getByRole("button", { name: "Discard" }));
    expect(useDraftInbox.getState().chat).toEqual({});
    expect(saveCharacter).not.toHaveBeenCalled();
  });
});
