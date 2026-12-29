/** How an in-character reply reads (ADR-0051): speech, `*gestures*` on their own lines, and an
 *  optional check, "[Insight — success] …" then "[failure] …". */
export type TalkLine = { kind: "speech" | "gesture"; text: string };
export type TalkCheck = { skill: string; success: string; failure: string };
export type TalkReply = { lines: TalkLine[]; check: TalkCheck | null };

const SUCCESS = /^\[\s*([^\]]+?)\s*[—–-]+\s*(success|sukces)\s*\]\s*(.*)$/i;
const FAILURE = /^\[\s*(?:[^\]]*?[—–-]+\s*)?(failure|porażka|fail)\s*\]\s*(.*)$/i;
const GESTURE = /^\*(.+)\*$/;

export function parseTalkReply(content: string): TalkReply {
  const lines: TalkLine[] = [];
  let check: TalkCheck | null = null;
  let branch: "success" | "failure" | null = null;
  for (const raw of content.split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    const success = line.match(SUCCESS);
    const failure = line.match(FAILURE);
    if (success && !check) {
      check = { skill: success[1].trim(), success: success[3].trim(), failure: "" };
      branch = "success";
    } else if (failure && check) {
      check.failure = failure[2].trim();
      branch = "failure";
    } else if (check && branch) {
      // A branch may run over more than one line.
      check[branch] = [check[branch], line].filter(Boolean).join(" ");
    } else {
      const gesture = line.match(GESTURE);
      lines.push(gesture ? { kind: "gesture", text: gesture[1].trim() } : { kind: "speech", text: line });
    }
  }
  return { lines, check };
}

/** A GM line split into what the players say and the `[asides]` to the NPC. */
export function parseGmLine(content: string): { notes: string[]; text: string } {
  const notes = [...content.matchAll(/\[([^\]]+)\]/g)].map((match) => match[1].trim());
  return { notes, text: content.replace(/\[[^\]]+\]/g, "").replace(/\s+/g, " ").trim() };
}
