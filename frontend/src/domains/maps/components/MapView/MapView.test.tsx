// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { inCampaign } from "../../../../lib/inCampaign";
import { clearMapInbox, openFromChat, useMapInbox } from "../../model/inbox";
import type { Marker } from "../../model/types";
import { MapView, type LinkOption } from "./MapView";

// jsdom hides popovers and has no showPopover.
HTMLElement.prototype.showPopover = function () {
  this.style.display = "block";
};

const api = vi.hoisted(() => ({ saveMarker: vi.fn(), markers: [] as unknown[] }));

const marker: Marker = {
  id: 7,
  x: 0.5,
  y: 0.5,
  title: "Keep",
  description: null,
  notes: null,
  icon: null,
  color: null,
  tags: [],
  targetType: null,
  targetId: null,
} as Marker;

vi.mock("../../api/maps", () => ({
  mapsKey: (campaignId: string) => ["maps", campaignId],
  useMarkers: () => ({ data: api.markers }),
  useTags: () => ({ data: [] }),
  useMapImage: () => ({ data: "blob:map" }),
  saveMarker: api.saveMarker,
  deleteMap: vi.fn(),
  deleteMarker: vi.fn(),
  renameMap: vi.fn(),
  uploadMapImage: vi.fn(),
}));

beforeEach(() => {
  clearMapInbox();
  api.markers = [marker];
});
afterEach(() => {
  cleanup();
  api.saveMarker.mockReset();
});

/** The page around the map keeps the picked marker in the address; here a state does. */
function Shown({ links, at = null }: { links: LinkOption[]; at?: number | null }) {
  const [selected, setSelected] = useState(at);
  return <MapView campaignId="c1" map={{ id: 1, name: "Realm", imageUrl: "/img" }} links={links} selected={selected} onSelect={setSelected} onDeleted={() => {}} />;
}

const deferred = () => {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => (resolve = done));
  return { promise, resolve };
};

describe("MapView arrow keys", () => {
  it("moves a held key from where the pin got to, not from the stale server place", async () => {
    const first = deferred();
    const second = deferred();
    api.saveMarker.mockReturnValueOnce(first.promise.then(() => marker)).mockReturnValueOnce(second.promise.then(() => marker));
    render(
      <QueryClientProvider client={new QueryClient()}>
        {inCampaign(<Shown links={[]} />, "maps/1")}
      </QueryClientProvider>,
    );
    const pin = screen.getByRole("button", { name: "Marker: Keep" });

    // Three presses before the first save answers: a held key.
    fireEvent.keyDown(pin, { key: "ArrowRight" });
    fireEvent.keyDown(pin, { key: "ArrowRight" });
    fireEvent.keyDown(pin, { key: "ArrowRight" });

    expect(api.saveMarker).toHaveBeenCalledTimes(1);
    expect(api.saveMarker.mock.calls[0][3].x).toBeCloseTo(0.51);
    // The pin is drawn where the keys took it, ahead of the server.
    let anchor = pin.parentElement!;
    while (!anchor.style.left) anchor = anchor.parentElement!;
    expect(parseFloat(anchor.style.left)).toBeCloseTo(53);

    await act(async () => first.resolve());
    expect(api.saveMarker).toHaveBeenCalledTimes(2);
    expect(api.saveMarker.mock.calls[1][3].x).toBeCloseTo(0.53);

    await act(async () => second.resolve());
    expect(api.saveMarker).toHaveBeenCalledTimes(2);
  });
});

describe("MapView marker link", () => {
  it("finds a record by name under its group and saves the link", async () => {
    api.saveMarker.mockResolvedValue(marker);
    const links = [
      { type: "character" as const, id: 3, name: "Madame Vespera Vale", place: "npcs/3" },
      { type: "map" as const, id: 3, name: "Vesper Isle", place: "maps/3" },
    ];
    render(
      <QueryClientProvider client={new QueryClient()}>
        {inCampaign(<Shown links={links} />, "maps/1")}
      </QueryClientProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Marker: Keep" }));
    const field = screen.getByRole<HTMLInputElement>("combobox", { name: "Links to" });
    fireEvent.change(field, { target: { value: "vesper" } });
    fireEvent.click(within(screen.getByRole("group", { name: "Maps" })).getByRole("option"));
    expect(field.value).toBe("Vesper Isle");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(JSON.stringify(api.saveMarker.mock.calls[0])).toContain('"targetType":"map","targetId":3'));
  });
});

describe("MapView linked record", () => {
  const links: LinkOption[] = [
    { type: "region", id: 4, name: "Salt Gate, in Lucia", place: "regions/4", preview: <p>Where the salt road enters.</p> },
    { type: "faction", id: 5, name: "The Pale Court", place: "factions/5" },
  ];
  const linked = { ...marker, description: "Two guards", targetType: "region", targetId: 4 } as Marker;
  const view = (at: number | null = null) => {
    const tree = () => (
      <QueryClientProvider client={client}>
        {inCampaign(<Shown links={links} at={at} />, "maps/1")}
      </QueryClientProvider>
    );
    const client = new QueryClient();
    const { rerender } = render(tree());
    return { again: () => rerender(tree()) };
  };

  it("shows the place beside the marker's own text and opens it", () => {
    api.markers = [linked];
    view();
    fireEvent.click(screen.getByRole("button", { name: "Marker: Keep" }));
    expect(screen.getByText("Where the salt road enters.")).toBeTruthy();
    expect(screen.getByDisplayValue("Two guards")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Open place" }).getAttribute("href")).toBe("/c/c1/regions/4");
  });

  it("reports unsaved edits, and keeps them on the open marker", () => {
    api.markers = [linked];
    view();
    fireEvent.click(screen.getByRole("button", { name: "Marker: Keep" }));
    fireEvent.change(screen.getByDisplayValue("Two guards"), { target: { value: "Three guards" } });
    expect(useMapInbox.getState().unsaved).toBe(true);
    // The open marker's own pin keeps what was typed.
    fireEvent.click(screen.getByRole("button", { name: "Marker: Keep" }));
    expect(screen.getByDisplayValue("Three guards")).toBeTruthy();
  });

  it("fills in Quillbert's link once and saves nothing until the GM does", async () => {
    api.saveMarker.mockResolvedValue({ ...marker, targetType: "faction", targetId: 5 });
    openFromChat({ type: "faction", id: 5, markerId: 7 });
    view(7);
    expect(screen.getByRole<HTMLInputElement>("combobox", { name: "Links to" }).value).toBe("The Pale Court");
    expect(useMapInbox.getState()).toMatchObject({ link: null, unsaved: true });
    expect(api.saveMarker).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(api.saveMarker.mock.calls[0][3]).toMatchObject({ targetType: "faction", targetId: 5 }));
    // Closed and opened again: the proposal is spent.
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    fireEvent.click(screen.getByRole("button", { name: "Marker: Keep" }));
    expect(screen.getByRole<HTMLInputElement>("combobox", { name: "Links to" }).value).toBe("");
  });

  it("drops the link from an untouched form when the place is deleted", () => {
    api.markers = [linked];
    const { again } = view();
    fireEvent.click(screen.getByRole("button", { name: "Marker: Keep" }));
    api.markers = [{ ...linked, targetType: null, targetId: null }];
    again();
    expect(screen.queryByRole("link", { name: "Open place" })).toBeNull();
    expect(useMapInbox.getState().unsaved).toBe(false);
  });
});
