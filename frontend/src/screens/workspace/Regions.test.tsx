// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Campaign } from "../../domains/campaign";
import { emptyRegion, useRegionInbox } from "../../domains/regions";
import { Regions } from "./Regions";

// jsdom hides popovers and has no showPopover.
HTMLElement.prototype.showPopover = function () {
  this.style.display = "block";
};

const api = vi.hoisted(() => ({ apiFetch: vi.fn() }));

vi.mock("../../lib/api", () => ({ apiFetch: api.apiFetch, ApiError: class extends Error {} }));
// The Connections section has its own tests.
vi.mock("../../domains/relationships", () => ({ Connections: () => null }));

const dto = (id: number, name: string, kind: string, parentRegionId: number | null, extra: object = {}) => ({
  id,
  parentRegionId,
  name,
  kind,
  isNotable: false,
  summary: null,
  description: null,
  readAloud: null,
  notes: null,
  tags: [],
  ...extra,
});

const REGIONS = [
  dto(1, "The Ember Reach", "realm", null),
  dto(2, "Port Kessel", "settlement", 1, { isNotable: true }),
  dto(3, "The Old Quarter", "district", 2),
  dto(4, "Market Row", "site", 3),
  dto(5, "The Gilded Flagon", "building", 4, { isNotable: true, summary: "The party's tavern." }),
  dto(6, "Temple of Ash", "building", 3, { isNotable: true }),
];

afterEach(() => {
  cleanup();
  api.apiFetch.mockReset();
});

const show = () => {
  api.apiFetch.mockImplementation(async (_path: string, init?: RequestInit) => {
    if (init?.method === "POST") return { status: 201, data: { ...dto(7, "", "site", null), ...JSON.parse(String(init.body)), id: 7 } };
    if (init?.method === "PATCH") return { status: 200, data: { ...REGIONS[0], ...JSON.parse(String(init.body)) } };
    return { status: 200, data: REGIONS };
  });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Regions campaign={{ id: "c1" } as Campaign} onNavigate={() => {}} />
    </QueryClientProvider>,
  );
};

describe("Regions", () => {
  it("opens the top place with every notable place under it, deeper ones saying where they sit", async () => {
    show();
    const page = await screen.findByRole("region", { name: "The Ember Reach" });
    const strip = within(page).getByRole("region", { name: "Notable here" });
    const cards = within(strip).getAllByRole("button");
    expect(cards.map((card) => card.textContent)).toEqual([
      "Port KesselSettlement",
      "The Gilded FlagonBuilding · in Market RowThe party's tavern.",
      "Temple of AshBuilding · in The Old Quarter",
    ]);
  });

  it("goes to a place from the strip, with breadcrumbs back up", async () => {
    show();
    const page = await screen.findByRole("region", { name: "The Ember Reach" });
    fireEvent.click(within(page).getByRole("button", { name: /^Temple of Ash/ }));
    await screen.findByRole("region", { name: "Temple of Ash" });
    const crumbs = screen.getByRole("navigation", { name: "Where this place sits" });
    expect(within(crumbs).getAllByRole("listitem").map((item) => item.textContent)).toEqual(["The Ember Reach", "Port Kessel", "The Old Quarter", "Temple of Ash"]);
    // The tree opened the branch down to it.
    const tree = screen.getByRole("navigation", { name: "All places" });
    expect(within(tree).getByRole("button", { name: /^Temple of Ash/ }).getAttribute("aria-current")).toBe("page");
  });

  it("adds a place inside the open one with a smaller kind, and saves it there", async () => {
    show();
    const page = await screen.findByRole("region", { name: "The Ember Reach" });
    fireEvent.click(within(page).getByRole("button", { name: "+ Add a place" }));
    const fresh = await screen.findByRole("region", { name: "New place" });
    expect((within(fresh).getByLabelText("Kind") as HTMLSelectElement).value).toBe("settlement");
    expect((within(fresh).getByLabelText("Inside") as HTMLInputElement).value).toBe("The Ember Reach");
    fireEvent.change(within(fresh).getByLabelText("Name"), { target: { value: "Coldwater Ford" } });
    fireEvent.click(within(fresh).getByRole("button", { name: "Create place" }));
    await waitFor(() => expect(api.apiFetch).toHaveBeenCalledWith("/campaigns/c1/regions", expect.objectContaining({ method: "POST" })));
    const body = JSON.parse(String(api.apiFetch.mock.calls.find(([, init]) => init?.method === "POST")![1].body));
    expect(body).toMatchObject({ name: "Coldwater Ford", kind: "settlement", parentRegionId: 1, isNotable: false });
  });

  it("refuses to leave unsaved writing and never offers a place inside itself as its parent", async () => {
    show();
    const page = await screen.findByRole("region", { name: "The Ember Reach" });
    fireEvent.click(within(within(page).getByRole("region", { name: "Notable here" })).getByRole("button", { name: /^Port Kessel/ }));
    const kessel = await screen.findByRole("region", { name: "Port Kessel" });
    fireEvent.click(within(kessel).getByLabelText("Inside"));
    expect(within(within(kessel).getByRole("listbox", { name: "Choices" })).getAllByRole("option").map((option) => option.textContent)).toEqual(["Nowhere (top level)", "The Ember Reach"]);
    fireEvent.change(within(kessel).getByLabelText("Summary"), { target: { value: "Busy harbour" } });
    fireEvent.click(within(kessel).getByRole("button", { name: /^The Old Quarter/ }));
    expect(screen.getByRole("status").textContent).toBe("Save or discard this place first.");
    expect(screen.getByRole("region", { name: "Port Kessel" })).toBeTruthy();
  });

  it("invites the first place in an empty campaign", async () => {
    api.apiFetch.mockResolvedValue({ status: 200, data: [] });
    render(
      <QueryClientProvider client={new QueryClient()}>
        <Regions campaign={{ id: "c1" } as Campaign} onNavigate={() => {}} />
      </QueryClientProvider>,
    );
    expect(await screen.findByText(/No places in this campaign yet/)).toBeTruthy();
  });

  it("opens a chat draft in the create state, and the draft's card shows the saved place", async () => {
    useRegionInbox.setState({ incoming: { draft: { ...emptyRegion("2", "building"), name: "The Brass Lantern" }, at: 1, campaignId: "c1", origin: "57/a" }, unsaved: false });
    show();
    const page = await screen.findByRole("region", { name: "New place" });
    expect((within(page).getByDisplayValue("The Brass Lantern") as HTMLInputElement).value).toBe("The Brass Lantern");
    // Writing is open, so Quillbert can't replace it.
    expect(useRegionInbox.getState().unsaved).toBe(true);
    fireEvent.click(within(page).getByRole("button", { name: "Create place" }));
    await waitFor(() => expect(useRegionInbox.getState().created["57/a"]).toBe("7"));
    expect(useRegionInbox.getState().incoming).toBeNull();
  });

  it("shows the place a created draft's card asks for", async () => {
    useRegionInbox.setState({ incoming: null, show: { id: "6", at: 2 }, unsaved: false });
    show();
    expect(await screen.findByRole("region", { name: "Temple of Ash" })).toBeTruthy();
  });
});
