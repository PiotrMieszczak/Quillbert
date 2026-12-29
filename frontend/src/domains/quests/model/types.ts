/** The quest log's five tabs, in the order docs/design/overview.md lists them. */
export const QUEST_STATUSES = ["available", "inprogress", "completed", "failed", "inactive"] as const;
export type QuestStatus = (typeof QUEST_STATUSES)[number];

export const STATUS_LABEL: Record<QuestStatus, string> = {
  available: "Available",
  inprogress: "In progress",
  completed: "Completed",
  failed: "Failed",
  inactive: "Inactive",
};

/** The tile's colour comes from the status, not from a stored colour (DEC-017). */
export const STATUS_TONE: Record<QuestStatus, string> = {
  available: "var(--accent)",
  inprogress: "var(--rel-professional)",
  completed: "var(--success)",
  failed: "var(--rel-enemy)",
  inactive: "var(--rel-neutral)",
};

export const MAX_STEPS = 99;

/** A quest as the page edits it: blank text is "", never null. */
export type Quest = {
  id: string;
  parentId: string | null;
  title: string;
  status: QuestStatus;
  summary: string;
  description: string;
  reward: string;
  notes: string;
  stepsDone: number;
  /** 0 means progress is not tracked. */
  stepsTotal: number;
  giverId: string | null;
  /** Where it happens (#250). */
  regionId: string | null;
  /** The written adventure it is part of (#219). */
  adventureId: string | null;
};

export type QuestDraft = Omit<Quest, "id">;

export const QUEST_TEXT = ["summary", "description", "reward", "notes"] as const;

export const emptyQuest = (status: QuestStatus = "available", parentId: string | null = null): QuestDraft => ({
  parentId,
  title: "",
  status,
  summary: "",
  description: "",
  reward: "",
  notes: "",
  stepsDone: 0,
  stepsTotal: 0,
  giverId: null,
  regionId: null,
  adventureId: null,
});

/** The tile's letter: the title's first, past a leading "The". */
export const glyphOf = (title: string) => (title.trim().replace(/^the\s+/i, "")[0] ?? "?").toUpperCase();

/** A step can be added only while the quest is under way and has steps left. */
export const canStep = (quest: Pick<Quest, "status" | "stepsDone" | "stepsTotal">) =>
  quest.status === "inprogress" && quest.stepsTotal > 0 && quest.stepsDone < quest.stepsTotal;

export const canReactivate = (status: QuestStatus) => status === "failed" || status === "inactive";

/** The ids under `id`, at any depth: a quest's parent can be none of them. */
export function descendantsOf(quests: Quest[], id: string): Set<string> {
  const found = new Set<string>();
  const walk = (parent: string) => {
    for (const quest of quests) {
      if (quest.parentId === parent && !found.has(quest.id)) {
        found.add(quest.id);
        walk(quest.id);
      }
    }
  };
  walk(id);
  return found;
}
