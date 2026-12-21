/** The scale of a place, smallest last (docs/data-model.md, Region; DEC-006). */
export const REGION_KINDS = ["realm", "settlement", "district", "site", "building", "wilderness"] as const;
export type RegionKind = (typeof REGION_KINDS)[number];

export const KIND_LABEL: Record<RegionKind, string> = {
  realm: "Realm",
  settlement: "Settlement",
  district: "District",
  site: "Site",
  building: "Building",
  wilderness: "Wilderness",
};

export const KIND_TONE: Record<RegionKind, string> = {
  realm: "var(--kind-realm)",
  settlement: "var(--kind-settlement)",
  district: "var(--kind-district)",
  site: "var(--kind-site)",
  building: "var(--kind-building)",
  wilderness: "var(--kind-wilderness)",
};

/** A place as the page edits it: blank text is "", never null. */
export type Region = {
  id: string;
  parentId: string | null;
  name: string;
  kind: RegionKind;
  isNotable: boolean;
  summary: string;
  description: string;
  readAloud: string;
  notes: string;
  tags: string[];
};

/** Tags are typed as one comma-separated line and split on save, as on the NPC page. */
export type RegionDraft = Omit<Region, "id" | "tags"> & { tags: string };

export const REGION_TEXT = ["summary", "description", "readAloud", "notes"] as const;

export const emptyRegion = (parentId: string | null = null, kind: RegionKind = "site"): RegionDraft => ({
  parentId,
  name: "",
  kind,
  isNotable: false,
  summary: "",
  description: "",
  readAloud: "",
  notes: "",
  tags: "",
});

export const toDraft = (region: Region): RegionDraft => ({ ...region, tags: region.tags.join(", ") });

export const splitTags = (line: string) =>
  line
    .split(",")
    .map((tag) => tag.trim())
    .filter(Boolean);

/** A sensible kind for a place made inside `parent`: one step smaller. */
export function kindInside(parent: RegionKind | undefined): RegionKind {
  if (parent === "realm") return "settlement";
  if (parent === "settlement") return "district";
  if (parent === "district") return "building";
  return "site";
}

export const childrenOf = (regions: Region[], id: string | null) => regions.filter((region) => region.parentId === id);

/** The places above `id`, outermost first. Stops on a loop the server would have refused. */
export function ancestorsOf(regions: Region[], id: string): Region[] {
  const byId = new Map(regions.map((region) => [region.id, region]));
  const found: Region[] = [];
  let parent = byId.get(id)?.parentId ?? null;
  while (parent && !found.some((region) => region.id === parent)) {
    const next = byId.get(parent);
    if (!next) break;
    found.unshift(next);
    parent = next.parentId;
  }
  return found;
}

/** The places under `id` at any depth, in tree order. */
export function descendantsOf(regions: Region[], id: string): Region[] {
  const found: Region[] = [];
  const seen = new Set<string>([id]);
  const walk = (parent: string) => {
    for (const child of childrenOf(regions, parent)) {
      if (seen.has(child.id)) continue;
      seen.add(child.id);
      found.push(child);
      walk(child.id);
    }
  };
  walk(id);
  return found;
}

/** "Notable here": the notable places anywhere under `id`, as Piotr approved on the canvas
 *  (2026-12-21). Each carries the place it sits in when that is not `id` itself. */
export const notableUnder = (regions: Region[], id: string) =>
  descendantsOf(regions, id)
    .filter((region) => region.isNotable)
    .map((region) => ({ region, within: region.parentId === id ? null : (regions.find((other) => other.id === region.parentId) ?? null) }));
