import { describe, expect, it } from "vitest";
import { isDay, localDay, longDay, tileDay } from "./types";

describe("session days", () => {
  it("takes today from the GM's clock, not from UTC", () => {
    expect(localDay(new Date(2026, 6, 5, 23, 50))).toBe("2026-07-05");
  });

  it("knows a real day from a made-up one", () => {
    expect(isDay("2026-07-05")).toBe(true);
    for (const bad of ["2026-02-30", "2026-13-01", "5 July", "", "2026-7-5"]) expect(isDay(bad)).toBe(false);
  });

  it("writes a day out without moving it across time zones", () => {
    expect(longDay("2026-07-05")).toBe("5 July 2026");
    expect(tileDay("2026-07-05")).toEqual({ day: "5", month: "Jul" });
    expect(tileDay("")).toEqual({ day: "", month: "" });
  });
});
