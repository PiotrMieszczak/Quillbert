import { describe, expect, it } from "vitest";
import { CARD, placeCards } from "./layout";

const cards = (count: number) => Array.from({ length: count }, (_, i) => ({ key: `c${i}`, spot: null }));
const ring = (count: number) => Array.from({ length: count }, (_, i) => ({ source: `c${i}`, target: `c${(i + 1) % count}` }));
const overlaps = (spots: Record<string, { x: number; y: number }>) => {
  const all = Object.values(spots);
  return all.flatMap((a, i) => all.slice(i + 1).filter((b) => Math.abs(a.x - b.x) < CARD.width && Math.abs(a.y - b.y) < CARD.height)).length;
};

describe("placeCards", () => {
  it("places every card without two on top of each other, the same way each time", () => {
    const spots = placeCards(cards(40), ring(40));
    expect(Object.keys(spots)).toHaveLength(40);
    expect(overlaps(spots)).toBe(0);
    expect(placeCards(cards(40), ring(40))).toEqual(spots);
  });

  it("leaves the cards the GM placed exactly where they are", () => {
    const placed = { key: "mine", spot: { x: 1234, y: -567 } };
    const spots = placeCards([placed, ...cards(5)], [{ source: "mine", target: "c0" }]);
    expect(spots.mine).toEqual(placed.spot);
    expect(overlaps(spots)).toBe(0);
  });

  it("has nothing to place on an empty map", () => {
    expect(placeCards([], [])).toEqual({});
  });
});
