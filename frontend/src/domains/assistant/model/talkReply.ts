/** How an in-character reply reads (ADR-0051): speech, `*gestures*`, an optional check,
 *  "[Insight — success] …" then "[failure] …", and "[New: …]" for what the reply made up (#338). */
export type TalkLine = { kind: "speech" | "gesture"; text: string };
export type TalkCheck = { skill: string; success: string; failure: string };
export type TalkReply = { lines: TalkLine[]; check: TalkCheck | null; news: string[] };

const SUCCESS = /^\[\s*([^\]]+?)\s*[—–-]+\s*(success|sukces)\s*\]\s*(.*)$/i;
const FAILURE = /^\[\s*(?:[^\]]*?[—–-]+\s*)?(failure|porażka|fail)\s*\]\s*(.*)$/i;
// "[New: …]" on its own line, or after the speech on the same line.
const NEW = /\[\s*(?:new|nowe|nowy|nowa)\s*:\s*([^\]]+?)\s*\]/gi;
// A gesture may share a line with speech: "„Then prove it.”*He taps the staff.*"
const GESTURE = /(\*[^*\n]+\*)/;

export function parseTalkReply(content: string): TalkReply {
  const lines: TalkLine[] = [];
  const news: string[] = [];
  let check: TalkCheck | null = null;
  let branch: "success" | "failure" | null = null;
  for (const raw of content.split("\n")) {
    const found = [...raw.matchAll(NEW)].map((match) => match[1]);
    news.push(...found);
    const line = raw.replace(NEW, "").trim();
    if (found.length) branch = null;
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
      for (const part of line.split(GESTURE)) {
        const text = part.trim();
        if (!text) continue;
        const gesture = /^\*(.+)\*$/.exec(text);
        lines.push(gesture ? { kind: "gesture", text: gesture[1].trim() } : { kind: "speech", text });
      }
    }
  }
  return { lines, check, news };
}

/** A GM line split into what the players say and the `[asides]` to the NPC. */
export function parseGmLine(content: string): { notes: string[]; text: string } {
  const notes = [...content.matchAll(/\[([^\]]+)\]/g)].map((match) => match[1].trim());
  return { notes, text: content.replace(/\[[^\]]+\]/g, "").replace(/\s+/g, " ").trim() };
}
