import { beforeEach, describe, expect, it, vi } from "vitest";
import { mapToolFromChat } from "./fromChat";
import { closeMap, openMapAt, setMarkerUnsaved, useMapInbox } from "./inbox";

const api = vi.hoisted(() => ({ listMaps: vi.fn(), listMarkers: vi.fn() }));
vi.mock("../api/maps", () => api);

const find = vi.fn();
const link = (args: object = {}) =>
  mapToolFromChat("link_marker", "c1", { map: "the vale", marker: "salt gate", targetType: "region", targetName: "Salt Gate", ...args }, find);

beforeEach(() => {
  closeMap();
  find.mockReset().mockResolvedValue([4]);
  api.listMaps.mockResolvedValue([
    { id: 1, name: "The Vale" },
    { id: 2, name: "Undercity" },
  ]);
  api.listMarkers.mockResolvedValue([
    { id: 7, title: "Salt Gate", targetType: null, targetId: null },
    { id: 8, title: "New marker" },
    { id: 9, title: "New marker" },
  ]);
});

describe("open_map", () => {
  it("opens a map, or a marker on it", async () => {
    expect(await mapToolFromChat("open_map", "c1", { map: "Undercity" }, find)).toEqual({ failed: false, text: "Opened Undercity." });
    expect(useMapInbox.getState().open).toMatchObject({ campaignId: "c1", mapId: 2, markerId: null });
    expect(await mapToolFromChat("open_map", "c1", { map: "The Vale", marker: "Salt Gate" }, find)).toMatchObject({ failed: false });
    expect(useMapInbox.getState()).toMatchObject({ open: { mapId: 1, markerId: 7 }, link: null, unsaved: false });
  });
});

describe("link_marker", () => {
  it("hands the form a link and tells the GM to save it", async () => {
    const result = await link();
    expect(result.failed).toBe(false);
    expect(result.text).toContain("Press Save");
    expect(useMapInbox.getState()).toMatchObject({ open: { mapId: 1, markerId: 7 }, link: { type: "region", id: 4 }, unsaved: true });
  });

  it("links to another map, never to its own", async () => {
    expect(await link({ targetType: "map", targetName: "Undercity" })).toMatchObject({ failed: false });
    expect(useMapInbox.getState().link).toEqual({ type: "map", id: 2 });
    closeMap();
    expect(await link({ targetType: "map", targetName: "The Vale" })).toMatchObject({ failed: true });
  });

  it.each([
    ["an unknown map", { map: "Nowhere" }, []],
    ["an unknown marker", { marker: "Nowhere" }, [4]],
    ["a repeated marker title", { marker: "New marker" }, [4]],
    ["an unknown record", {}, []],
    ["a repeated record name", {}, [4, 5]],
    ["an unknown link type", { targetType: "quest" }, [4]],
    ["no marker", { marker: undefined }, [4]],
  ])("changes nothing for %s", async (_, args, ids) => {
    find.mockResolvedValue(ids);
    expect(await link(args)).toMatchObject({ failed: true });
    expect(useMapInbox.getState()).toMatchObject({ open: null, link: null });
  });

  it("never replaces unsaved edits, even ones begun during the lookup", async () => {
    openMapAt("c1", 2);
    setMarkerUnsaved(true);
    expect(await link()).toMatchObject({ failed: true, text: expect.stringContaining("unsaved") });
    setMarkerUnsaved(false);
    find.mockImplementation(async () => {
      setMarkerUnsaved(true);
      return [4];
    });
    expect(await link()).toMatchObject({ failed: true });
    expect(useMapInbox.getState().open).toMatchObject({ mapId: 2 });
  });
});
