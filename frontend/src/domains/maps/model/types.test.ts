import { expect, test } from "vitest";
import { aspectChanged, toFraction, withTag } from "./types";

const box = { left: 100, top: 50, width: 400, height: 200 };

test("a click becomes a fraction of the image, whatever its zoom", () => {
  expect(toFraction(200, 100, box)).toEqual({ x: 0.25, y: 0.25 });
  expect(toFraction(300, 150, { left: 100, top: 50, width: 800, height: 400 })).toEqual({ x: 0.25, y: 0.25 });
});

test("a point outside the image is clamped to its edge", () => {
  expect(toFraction(0, 0, box)).toEqual({ x: 0, y: 0 });
  expect(toFraction(900, 900, box)).toEqual({ x: 1, y: 1 });
});

test("a new resolution keeps the shape; a crop does not", () => {
  expect(aspectChanged({ width: 2000, height: 1000 }, { width: 4000, height: 2000 })).toBe(false);
  expect(aspectChanged({ width: 2000, height: 1000 }, { width: 2000, height: 1200 })).toBe(true);
});

test("a tag is tidied and added once", () => {
  expect(withTag(["town"], "  free   port ")).toEqual(["town", "free port"]);
  expect(withTag(["town"], "town")).toEqual(["town"]);
  expect(withTag(["town"], "  ")).toEqual(["town"]);
});
