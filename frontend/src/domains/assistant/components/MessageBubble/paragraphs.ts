const LABELS = /S\d+/g;
const CITE_GROUP = /\[(S\d+(?:[,\s]+S\d+)*)\]/g;
// A blank line, or a line break before a line that opens with "Idea:": an idea the model
// put right under a cited line is still its own block, never part of the cited one.
const PARAGRAPH_BREAK = /\n\s*\n|\n(?=[ \t]*idea:)/i;
const IDEA = /^idea:/i;
// Quillbert's marks on a paragraph that quotes Crucible's numbers (ADR-0040) or the page the GM
// has open (ADR-0046).
const CRUCIBLE = /\[crucible\]/i;
const SCREEN = /\[screen\]/i;
const MARKS = /\s*\[(?:crucible|screen)\]/gi;

const HEADING_MARKS = /^#{1,6}\s+/;
const TITLE_WORDS = 8;

// Words that only say what kind of thing follows or join a name together.
const LABEL_WORDS = new Set(
  "npc npcs pc pcs character characters player players faction factions place places region regions quest quests map maps item items page sheet profile stats summary overview notes details background s a an and at for from in of on the".split(" "),
);
const wordsOf = (text: string) => text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

/** One line that only names what follows: a Markdown heading, or under eight words with no
 *  sentence end, all of them label words or words of the reply's cited text. Any other word
 *  may be a claim ("Selma secretly works for the Vales"), so it stays an idea (BND-008).
 *  A list item is a claim of its own, so never a title. */
function isTitle(text: string, cited: ReadonlySet<string>) {
  if (text.includes("\n") || IDEA.test(text) || /^([-*•]|\d+[.)])\s/.test(text)) return false;
  if (HEADING_MARKS.test(text)) return true;
  if (text.split(/\s+/).length >= TITLE_WORDS || /[.!?…]["”’)]*$/.test(text)) return false;
  return wordsOf(text).every((word) => LABEL_WORDS.has(word) || cited.has(word));
}

/** `from`: what a paragraph with no source label rests on instead. */
type Block = { text: string; idea: boolean; from?: "crucible" | "screen"; title?: boolean };

/** Blank-line-separated blocks; a block with no label the reply resolved is the
 *  assistant's own idea (ADR-0026 decision 2), and so is one that opens with "Idea:".
 *  The server keeps only labels it showed. A block marked [Crucible] quotes the
 *  Crucible engine's numbers and one marked [Screen] the record on the open page: neither a
 *  cited fact nor an idea. A title line right above
 *  a cited block makes no claim, so it is no idea either (#226). */
export function paragraphs(content: string, resolved: ReadonlySet<string>): Block[] {
  const blocks: Block[] = content
    .split(PARAGRAPH_BREAK)
    .filter((block) => block.trim())
    .map((text) => {
      const labels = [...text.matchAll(CITE_GROUP)].flatMap((group) => group[1].match(LABELS) ?? []);
      // A paragraph the model opened with "Idea:" is an idea even if it cited something.
      const said = IDEA.test(text.trim());
      const from = CRUCIBLE.test(text) ? "crucible" : SCREEN.test(text) ? "screen" : undefined;
      if (!said && from) {
        // Not the material's: no source label shows beside it, since the server
        // resolves none there.
        const bare = text.replace(MARKS, "").replace(CITE_GROUP, "").replace(/[ \t]+$/gm, "");
        return { text: bare.trim(), idea: false, from };
      }
      // A stray marker on an idea is dropped, never shown as text.
      const shown = text.replace(MARKS, "").trim();
      return { text: shown, idea: said || !labels.some((label) => resolved.has(label)) };
    });
  const cited = new Set(blocks.filter((block) => !block.idea && !block.from).flatMap((block) => wordsOf(block.text)));
  return blocks.map((block, index) => {
    const next = blocks[index + 1];
    const titles = block.idea && next && !next.idea && !next.from && isTitle(block.text, cited);
    return titles ? { text: block.text.replace(HEADING_MARKS, ""), idea: false, title: true } : block;
  });
}
