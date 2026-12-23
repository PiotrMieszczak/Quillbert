const LABELS = /S\d+/g;
const CITE_GROUP = /\[(S\d+(?:[,\s]+S\d+)*)\]/g;
// A blank line, or a line break before a line that opens with "Idea:": an idea the model
// put right under a cited line is still its own block, never part of the cited one.
const PARAGRAPH_BREAK = /\n\s*\n|\n(?=[ \t]*idea:)/i;
const IDEA = /^idea:/i;
// Quillbert's mark on a paragraph that quotes Crucible's screen (ADR-0040).
const CRUCIBLE = /\[crucible\]/i;
const CRUCIBLE_MARKS = /\s*\[crucible\]/gi;

/** Blank-line-separated blocks; a block with no label the reply resolved is the
 *  assistant's own idea (ADR-0026 decision 2), and so is one that opens with "Idea:".
 *  The server keeps only labels it showed. A block marked [Crucible] quotes the
 *  Crucible engine's numbers: neither a cited fact nor an idea. */
export function paragraphs(content: string, resolved: ReadonlySet<string>) {
  return content
    .split(PARAGRAPH_BREAK)
    .filter((block) => block.trim())
    .map((text) => {
      const labels = [...text.matchAll(CITE_GROUP)].flatMap((group) => group[1].match(LABELS) ?? []);
      // A paragraph the model opened with "Idea:" is an idea even if it cited something.
      const said = IDEA.test(text.trim());
      if (!said && CRUCIBLE.test(text)) {
        // The engine's numbers, not the material's: no source label shows beside
        // them, since the server resolves none there.
        const bare = text.replace(CRUCIBLE_MARKS, "").replace(CITE_GROUP, "").replace(/[ \t]+$/gm, "");
        return { text: bare.trim(), idea: false, crucible: true };
      }
      // A stray marker on an idea is dropped, never shown as text.
      const shown = text.replace(CRUCIBLE_MARKS, "").trim();
      return { text: shown, idea: said || !labels.some((label) => resolved.has(label)), crucible: false };
    });
}
