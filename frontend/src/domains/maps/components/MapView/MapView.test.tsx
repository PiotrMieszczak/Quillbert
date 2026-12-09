// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Marker } from "../../model/types";
import { MapView } from "./MapView";

const api = vi.hoisted(() => ({ saveMarker: vi.fn() }));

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
  useMarkers: () => ({ data: [marker] }),
  useTags: () => ({ data: [] }),
  useMapImage: () => ({ data: "blob:map" }),
  saveMarker: api.saveMarker,
  deleteMap: vi.fn(),
  deleteMarker: vi.fn(),
  renameMap: vi.fn(),
  uploadMapImage: vi.fn(),
}));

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
        <MapView campaignId="c1" map={{ id: 1, name: "Realm", imageUrl: "/img" }} links={[]} onOpenMap={() => {}} onClose={() => {}} />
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
