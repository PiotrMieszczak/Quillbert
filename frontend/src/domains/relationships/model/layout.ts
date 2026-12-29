import { forceCollide, forceLink, forceManyBody, forceSimulation, forceX, forceY, type SimulationNodeDatum } from "d3-force";
import type { Spot } from "./graph";

/** A card's size on the map, in the map's own units. */
export const CARD = { width: 178, height: 48 };

// Cards are wide and low, so the picture is worked out round and then pressed flat.
const FLAT = 0.88;
const APART = CARD.width / 2 + 6;

type Dot = SimulationNodeDatum & { key: string };

/** Finds a place for every record that has none yet, beside what it is connected to. Those already
 *  placed never move. The same records always land in the same places. */
export function placeCards(records: { key: string; spot: Spot | null | undefined }[], lines: { source: string; target: string }[]): Record<string, Spot> {
  const spots: Record<string, Spot> = {};
  for (const { key, spot } of records) if (spot) spots[key] = spot;
  if (Object.keys(spots).length === records.length) return spots;
  const known = new Set(records.map(({ key }) => key));
  const links = lines.filter(({ source, target }) => known.has(source) && known.has(target) && source !== target).map((line) => ({ ...line }));
  const dots: Dot[] = records.map(({ key, spot }) => {
    if (spot) return { key, x: spot.x, y: spot.y / FLAT, fx: spot.x, fy: spot.y / FLAT };
    const near = links.flatMap(({ source, target }) => spots[source === key ? target : target === key ? source : ""] ?? []);
    // Without a placed neighbour d3 starts it on its own spiral.
    return near.length ? { key, x: near.reduce((sum, { x }) => sum + x, 0) / near.length + 1, y: near.reduce((sum, { y }) => sum + y / FLAT, 0) / near.length + 1 } : { key };
  });
  const picture = forceSimulation(dots)
    .force("link", forceLink<Dot, { source: string; target: string }>(links).id(({ key }) => key).distance(CARD.width * 1.2))
    .force("apart", forceManyBody().strength(-2000).distanceMax(1500))
    // Holds apart groups that share no line together.
    .force("x", forceX().strength(0.1))
    .force("y", forceY().strength(0.09))
    .stop()
    .tick(300);
  // Untangled first and only then kept from overlapping, or cards block each other's way.
  picture.force("collide", forceCollide(APART).iterations(3)).alpha(0.5).tick(120);
  for (const { key, x = 0, y = 0 } of dots) spots[key] ??= { x: Math.round(x), y: Math.round(y * FLAT) };
  return spots;
}
