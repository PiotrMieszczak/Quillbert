// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { inCampaign } from "../../lib/inCampaign";
import type { Campaign } from "../../domains/campaign";
import { clearMapInbox } from "../../domains/maps";
import { Maps } from "./Maps";

// The real map screen and queries over a one-map server: what a GM sees after each change.
const server = vi.hoisted(() => ({
  maps: [] as { id: number; name: string; imageUrl: string | null }[],
  uploads: 0,
  calls: [] as string[],
}));

vi.mock("../../lib/api", async (original) => ({
  ...(await original<object>()),
  apiBlob: async (url: string) => new File([], url),
  apiFetch: async (url: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    server.calls.push(`${method} ${url}`);
    if (method === "GET") return { data: url.endsWith("/maps") ? server.maps : [] };
    if (method === "DELETE") {
      server.maps = [];
      return { data: null };
    }
    const change = method === "POST" ? { imageUrl: `/img?v=${++server.uploads}` } : JSON.parse(init!.body as string);
    server.maps = [{ ...server.maps[0], ...change }];
    return { data: server.maps[0] };
  },
}));

vi.mock("../../domains/cast", () => ({
  useCharacters: () => ({ data: [] }),
  useFactions: () => ({ data: [] }),
}));

const upload = (label: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { files: [new File(["x"], "map.png", { type: "image/png" })] } });

beforeEach(async () => {
  server.maps = [{ id: 1, name: "Realm", imageUrl: null }];
  server.uploads = 0;
  URL.createObjectURL = (blob) => `blob:${(blob as File).name}`;
  render(
    <QueryClientProvider client={new QueryClient()}>
      {inCampaign((record) => <Maps campaign={{ id: "c1" } as Campaign} record={record} />, "maps")}
    </QueryClientProvider>,
  );
  fireEvent.click(await screen.findByRole("link", { name: /Realm/ }));
  await waitFor(() => expect(server.calls).toContain("GET /campaigns/c1/maps/1/markers"));
  server.calls = [];
});

afterEach(() => {
  cleanup();
  clearMapInbox();
  vi.restoreAllMocks();
});

describe("Maps after a change", () => {
  it("shows an uploaded image, then its replacement", async () => {
    upload("Upload image");
    expect((await screen.findByAltText("Map of Realm")).getAttribute("src")).toBe("blob:/img?v=1");
    expect((screen.getByRole("button", { name: "Add marker" }) as HTMLButtonElement).disabled).toBe(false);

    upload("Replace image");
    await waitFor(() => expect(screen.getByAltText("Map of Realm").getAttribute("src")).toBe("blob:/img?v=2"));
  });

  it("lists a renamed map under its new name", async () => {
    const name = screen.getByLabelText("Map name");
    fireEvent.change(name, { target: { value: "Hesperia" } });
    fireEvent.blur(name);
    fireEvent.click(screen.getByRole("link", { name: "All maps" }));
    expect(await screen.findByRole("link", { name: /Hesperia/ })).toBeTruthy();
  });

  it("drops a deleted map without asking for its markers again", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    fireEvent.click(screen.getByRole("button", { name: "Delete map" }));
    expect(await screen.findByText("No maps in this campaign yet.")).toBeTruthy();
    expect(server.calls).not.toContain("GET /campaigns/c1/maps/1/markers");
  });
});
