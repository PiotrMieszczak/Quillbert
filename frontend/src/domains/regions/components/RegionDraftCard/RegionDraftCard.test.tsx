// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { inCampaign } from "../../../../lib/inCampaign";
import { parseRegionDraft, putRegionInChat, useRegionInbox } from "../../model/assistantDraft";
import { type Region } from "../../model/types";
import { RegionDraftCard } from "./RegionDraftCard";

const saveRegion = vi.fn();
let regions: Region[] = [];
let pending = false;
vi.mock("../../api/regions", () => ({
  regionsKey: (campaignId: string) => ["regions", campaignId],
  saveRegion: (...args: unknown[]) => saveRegion(...args),
  useRegions: () => (pending ? { data: undefined, isPending: true } : { data: regions, isPending: false }),
}));

afterEach(cleanup);

const kessel: Region = { id: "4", parentId: null, name: "Port Kessel", kind: "settlement", isNotable: false, summary: "", description: "", readAloud: "", notes: "", tags: [] };

function show(args: object, props: Partial<Parameters<typeof RegionDraftCard>[0]> = {}) {
  const parsed = parseRegionDraft(args, (label) => (label === "S1" ? "Paal.pdf, p. 4" : undefined));
  if ("error" in parsed) throw new Error(parsed.error);
  putRegionInChat(parsed, "c1", "57", "call_1");
  return render(
    <QueryClientProvider client={new QueryClient()}>
      {inCampaign(<RegionDraftCard campaignId="c1" origin="57/call_1" onShowForm={() => {}} onLeave={() => {}} {...props} />)}
    </QueryClientProvider>,
  );
}

describe("RegionDraftCard", () => {
  beforeEach(() => {
    useRegionInbox.setState({ chat: {}, created: {}, incoming: null, unsaved: false });
    saveRegion.mockReset();
    regions = [kessel];
    pending = false;
  });

  it("waits for the places to load before matching the parent or creating", () => {
    pending = true;
    show({ name: "The Gilded Flagon", parentName: "Port Kessel" });
    expect(screen.queryByText(/No place in your campaign/)).toBeNull();
    expect((screen.getByRole("button", { name: "Create The Gilded Flagon" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("links a created place's card to that place", () => {
    const onLeave = vi.fn();
    useRegionInbox.setState({ created: { "57/call_1": "4" } });
    render(
      <QueryClientProvider client={new QueryClient()}>
        {inCampaign(<RegionDraftCard campaignId="c1" origin="57/call_1" onShowForm={() => {}} onLeave={onLeave} />)}
      </QueryClientProvider>,
    );
    const link = screen.getByRole("link", { name: "Open Port Kessel" });
    expect(link.getAttribute("href")).toBe("/c/c1/regions/4");
    fireEvent.click(link);
    expect(onLeave).toHaveBeenCalled();
  });

  it("shows every filled field with its source or an idea mark", () => {
    show({ name: "The Gilded Flagon", kind: "building", parentName: "Port Kessel", readAloud: "Smoke and brass.", sources: { name: ["S1"] } });
    expect(screen.getByRole("heading", { name: "The Gilded Flagon" })).toBeTruthy();
    expect(screen.getByText("Draft place · not saved")).toBeTruthy();
    expect(screen.getByText("Name from Paal.pdf, p. 4")).toBeTruthy();
    expect(screen.getByText("Building")).toBeTruthy();
    expect(screen.getByText("Smoke and brass.")).toBeTruthy();
    expect(screen.getAllByText("✦ Idea, not from your material")).toHaveLength(3);
  });

  it("creates the place through the ordinary create call, inside its parent, only on click", async () => {
    saveRegion.mockImplementation(async (_campaign: string, _id: null, draft: Region) => {
      const saved = { ...draft, id: "7", tags: [] };
      regions = [kessel, saved];
      return saved;
    });
    const view = show({ name: "The Gilded Flagon", kind: "building", parentName: "port kessel" });
    expect(saveRegion).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Create The Gilded Flagon" }));
    await vi.waitFor(() => expect(useRegionInbox.getState().created["57/call_1"]).toBe("7"));
    expect(saveRegion).toHaveBeenCalledWith("c1", null, expect.objectContaining({ name: "The Gilded Flagon", parentId: "4", notes: "", tags: "" }));
    view.rerender(
      <QueryClientProvider client={new QueryClient()}>
        {inCampaign(<RegionDraftCard campaignId="c1" origin="57/call_1" onShowForm={() => {}} onLeave={() => {}} />)}
      </QueryClientProvider>,
    );
    expect(screen.getByRole("article", { name: "Created The Gilded Flagon" })).toBeTruthy();
    expect(screen.getByText("Building in Port Kessel")).toBeTruthy();
  });

  it("says when the named parent is not in the campaign", () => {
    show({ name: "The Gilded Flagon", parentName: "Port Kesel" });
    expect(screen.getByText(/No place in your campaign is called “Port Kesel”/)).toBeTruthy();
  });

  it("opens the draft on the Regions page, but never over unsaved writing", () => {
    const onShowForm = vi.fn();
    useRegionInbox.setState({ unsaved: true });
    show({ name: "The Gilded Flagon" }, { onShowForm });
    fireEvent.click(screen.getByRole("button", { name: "Edit on page" }));
    expect(screen.getByRole("alert").textContent).toMatch(/Save or discard/);
    expect(onShowForm).not.toHaveBeenCalled();
    useRegionInbox.setState({ unsaved: false });
    fireEvent.click(screen.getByRole("button", { name: "Edit on page" }));
    expect(onShowForm).toHaveBeenCalled();
    expect(useRegionInbox.getState().incoming).toMatchObject({ campaignId: "c1", origin: "57/call_1", draft: { name: "The Gilded Flagon" } });
  });

  it("discards without saving", () => {
    show({ name: "The Gilded Flagon" });
    fireEvent.click(screen.getByRole("button", { name: "Discard" }));
    expect(useRegionInbox.getState().chat).toEqual({});
    expect(saveRegion).not.toHaveBeenCalled();
  });
});
