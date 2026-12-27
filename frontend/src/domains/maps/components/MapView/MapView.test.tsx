// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { closeMap, openMapAt, useMapInbox } from "../../model/inbox";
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
  closeMap();
  api.markers = [marker];
});
afterEach(() => {
  cleanup();
  api.saveMarker.mockReset();
});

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
        <MapView campaignId="c1" map={{ id: 1, name: "Realm", imageUrl: "/img" }} links={[]} onOpenLink={() => {}} onClose={() => {}} />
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
      { type: "character" as const, id: 3, name: "Madame Vespera Vale" },
      { type: "map" as const, id: 3, name: "Vesper Isle" },
    ];
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MapView campaignId="c1" map={{ id: 1, name: "Realm", imageUrl: "/img" }} links={links} onOpenLink={() => {}} onClose={() => {}} />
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
    { type: "region", id: 4, name: "Salt Gate, in Lucia", preview: <p>Where the salt road enters.</p> },
    { type: "faction", id: 5, name: "The Pale Court" },
  ];
  const linked = { ...marker, description: "Two guards", targetType: "region", targetId: 4 } as Marker;
  const view = (onOpenLink = vi.fn()) => {
    const tree = () => (
      <QueryClientProvider client={client}>
        <MapView campaignId="c1" map={{ id: 1, name: "Realm", imageUrl: "/img" }} links={links} onOpenLink={onOpenLink} onClose={() => {}} />
      </QueryClientProvider>
    );
    const client = new QueryClient();
    const { rerender } = render(tree());
    return { onOpenLink, again: () => rerender(tree()) };
  };

  it("shows the place beside the marker's own text and opens it", () => {
    api.markers = [linked];
    const { onOpenLink } = view();
    fireEvent.click(screen.getByRole("button", { name: "Marker: Keep" }));
    expect(screen.getByText("Where the salt road enters.")).toBeTruthy();
    expect(screen.getByDisplayValue("Two guards")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Open place" }));
    expect(onOpenLink).toHaveBeenCalledWith(links[0]);
  });

  it("asks to save or close before leaving unsaved edits", () => {
    api.markers = [linked];
    const { onOpenLink } = view();
    fireEvent.click(screen.getByRole("button", { name: "Marker: Keep" }));
    fireEvent.change(screen.getByDisplayValue("Two guards"), { target: { value: "Three guards" } });
    fireEvent.click(screen.getByRole("button", { name: "Open place" }));
    expect(onOpenLink).not.toHaveBeenCalled();
    expect(screen.getByRole("status").textContent).toContain("Save this marker first");
    expect(useMapInbox.getState().unsaved).toBe(true);
    // The open marker's own pin keeps what was typed.
    fireEvent.click(screen.getByRole("button", { name: "Marker: Keep" }));
    expect(screen.getByDisplayValue("Three guards")).toBeTruthy();
  });

  it("fills in Quillbert's link once and saves nothing until the GM does", async () => {
    api.saveMarker.mockResolvedValue({ ...marker, targetType: "faction", targetId: 5 });
    openMapAt("c1", 1, 7, { type: "faction", id: 5 });
    view();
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
    expect(screen.queryByRole("button", { name: "Open place" })).toBeNull();
    expect(useMapInbox.getState().unsaved).toBe(false);
  });
});
