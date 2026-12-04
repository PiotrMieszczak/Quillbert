import type { SheetField } from "../../model/types";

export type Rated = { field: SheetField; label: string };

/** A rated list in groups: a field labelled "Pilot (Spacecraft)" right after "Pilot" is that
 *  skill's speciality, shown under it as "Spacecraft". */
export function ratingGroups(fields: SheetField[]): Rated[][] {
  const groups: Rated[][] = [];
  for (const field of fields) {
    const parent = groups.at(-1)?.[0].field.label;
    const prefix = `${parent} (`;
    if (parent && field.label.startsWith(prefix) && field.label.endsWith(")"))
      groups.at(-1)!.push({ field, label: field.label.slice(prefix.length, -1) });
    else groups.push([{ field, label: field.label }]);
  }
  return groups;
}
