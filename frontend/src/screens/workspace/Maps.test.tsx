// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { inCampaign } from "../../lib/inCampaign";
import type { Campaign } from "../../domains/campaign";
import { ApiError } from "../../lib/api";
import { Maps } from "./Maps";

const api = vi.hoisted(() => ({ createMap: vi.fn() }));

vi.mock("../../domains/maps", () => ({
  MapView: () => null,
  createMap: api.createMap,
  mapsKey: (campaignId: string) => ["maps", campaignId],
  useMapInbox: () => null,
  useMaps: () => ({ data: [] }),
}));

vi.mock("../../domains/cast", () => ({
  useCharacters: () => ({ data: [] }),
  useFactions: () => ({ data: [] }),
}));

vi.mock("../../domains/regions", () => ({ useRegions: () => ({ data: [] }) }));

afterEach(() => {
  cleanup();
  api.createMap.mockReset();
});

const addMap = (name: string) => {
  render(
    <QueryClientProvider client={new QueryClient()}>
      {inCampaign((record) => <Maps campaign={{ id: "c1" } as Campaign} record={record} />, "maps")}
    </QueryClientProvider>,
  );
  fireEvent.change(screen.getByLabelText("New map name"), { target: { value: name } });
  fireEvent.click(screen.getByRole("button", { name: "Add map" }));
};

describe("Maps", () => {
  it("says why a map could not be created and keeps the name", async () => {
    api.createMap.mockRejectedValue(new ApiError(422, "A map with that name already exists."));
    addMap("Realm");
    expect((await screen.findByRole("alert")).textContent).toBe("A map with that name already exists.");
    expect((screen.getByLabelText("New map name") as HTMLInputElement).value).toBe("Realm");
  });

  it("asks to check the connection when the request never arrives", async () => {
    api.createMap.mockRejectedValue(new TypeError("Failed to fetch"));
    addMap("Realm");
    expect((await screen.findByRole("alert")).textContent).toBe("Check your connection and try again.");
  });
});
