const LABELS = /S\d+/g;
const CITE_GROUP = /\[(S\d+(?:[,\s]+S\d+)*)\]/g;
const PARAGRAPH_BREAK = /\n\s*\n/;

/** Blank-line-separated blocks; a block with no label the reply resolved is the
 *  assistant's own idea (ADR-0026 decision 2). The server keeps only labels it showed. */
export function paragraphs(content: string, resolved: ReadonlySet<string>) {
  return content
    .split(PARAGRAPH_BREAK)
    .filter((block) => block.trim())
    .map((text) => {
      const labels = [...text.matchAll(CITE_GROUP)].flatMap((group) => group[1].match(LABELS) ?? []);
      return { text: text.trim(), idea: !labels.some((label) => resolved.has(label)) };
    });
}
