// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { inCampaign } from "../../../../lib/inCampaign";
import { useDraftInbox } from "../../model/assistantDraft";
import { CreatedCard } from "./CreatedCard";

const uploadPortrait = vi.fn(async () => ({}));
const file = new File(["png"], "portrait.png", { type: "image/png" });
vi.mock("../../api/characters", () => ({
  charactersKey: (campaignId: string) => ["cast", "characters", campaignId],
  uploadPortrait: (...args: unknown[]) => uploadPortrait(...(args as [])),
  useCharacter: () => ({
    data: { id: "9", name: "Selma Varde", role: "Port officer", relationship: "enemy", isPlayer: false, bio: "", portraitUrl: null },
  }),
  usePortrait: () => ({ data: undefined }),
  usePortraitPrompt: () => ({ data: { description: "Selma, port officer.", style: "ink", styles: ["ink"] }, isLoading: false }),
  generatePortrait: async () => file,
}));
globalThis.URL.createObjectURL = () => "blob:draft";
globalThis.URL.revokeObjectURL = () => {};

afterEach(cleanup);

const show = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      {inCampaign(<CreatedCard campaignId="c1" origin="57" onLeave={() => {}} />)}
    </QueryClientProvider>,
  );

describe("CreatedCard portrait", () => {
  beforeEach(() => uploadPortrait.mockClear());

  it("offers a portrait on request when none was asked for", () => {
    useDraftInbox.setState({ created: { "57": "9" }, portraitAsked: { "57": false } });
    show();
    expect(screen.queryByText("Physical description")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Generate portrait" }));
    expect(screen.getByText("Physical description")).toBeTruthy();
  });

  it("opens the generator when asked, and saves only the draft the GM keeps, marked generated", async () => {
    useDraftInbox.setState({ created: { "57": "9" }, portraitAsked: { "57": true } });
    show();
    fireEvent.click(screen.getByRole("button", { name: "Generate" }));
    fireEvent.click(await screen.findByRole("button", { name: "Use this portrait" }));
    await vi.waitFor(() => expect(uploadPortrait).toHaveBeenCalledWith("c1", "9", file, true));
  });
});
