/** One paragraph of a drafted summary. `sources` are the log's lines it rests on; none means it
 *  is Quillbert's idea, not something the log says (ADR-0026, ADR-0042). */
export type SummaryPart = { text: string; sources: LogLine[] };

/** A line of the log that holds text, numbered from 1 as the server counts them. */
export type LogLine = { number: number; text: string };

/** What Save and Edit take: the parts that rest on the log. An idea is not part of the record. */
export const summaryText = (parts: SummaryPart[]) =>
  parts
    .filter((part) => part.sources.length > 0)
    .map((part) => part.text)
    .join("\n\n");

/** Where a cited line stands in the log, or null when the log no longer has it. The number
 *  decides, since a log may repeat a line; after an edit moved it, its text does. */
export function findLine(log: string, line: LogLine): { start: number; end: number } | null {
  const same = [...log.matchAll(/[^\r\n]+/g)]
    .map((match) => ({ start: match.index + match[0].length - match[0].trimStart().length, text: match[0].trim() }))
    .filter(({ text }) => text)
    .map((found, at) => ({ ...found, number: at + 1 }))
    .filter(({ text }) => text === line.text);
  const found = same.find(({ number }) => number === line.number) ?? same[0];
  return found ? { start: found.start, end: found.start + found.text.length } : null;
}
