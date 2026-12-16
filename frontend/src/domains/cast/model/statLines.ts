import type { Sheet, StatValue, Stats } from "./types";

/** One line per sheet section, "Strength 7 · Dexterity 9"; a list reads "Pilot 2, Gun Combat 1".
 *  Labels come from the sheet when it has loaded, else the keys are shown. */
export function statLines(stats: Stats, sheet: Sheet | null | undefined): { label: string; text: string }[] {
  const value = (item: StatValue) =>
    Array.isArray(item) ? item.map((row) => Object.values(row).join(" ")).join(", ") : String(item);
  return Object.entries(stats).flatMap(([key, values]) => {
    const section = sheet?.sections.find((candidate) => candidate.key === key);
    const labels = Object.fromEntries((section?.fields ?? []).map((field) => [field.key, field.label]));
    const parts = Object.entries(values).map(([field, item]) =>
      Array.isArray(item) ? value(item) : `${labels[field] ?? field} ${value(item)}`,
    );
    return parts.length ? [{ label: section?.label ?? key, text: parts.join(" · ") }] : [];
  });
}
