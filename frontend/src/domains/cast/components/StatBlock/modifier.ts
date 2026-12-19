import type { SheetField } from "../../model/types";

const ABILITIES = /^(str|dex|con|int|wis|cha)/i;

/** D&D's ability modifier, (score − 10) / 2 rounded down with its sign, for the six ability
 *  tiles; null for any other tile, such as Armor Class. A tile left empty shows a dash. */
export function dndModifier(field: SheetField, score: number | undefined): string | null {
  if (!ABILITIES.test(field.key) && !ABILITIES.test(field.label)) return null;
  if (score === undefined) return "\u2014";
  const value = Math.floor((score - 10) / 2);
  return value < 0 ? `\u2212${-value}` : `+${value}`;
}
