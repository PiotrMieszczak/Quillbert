/** One paragraph of a drafted summary. `sources` are the log's lines it rests on; none means it
 *  is Quillbert's idea, not something the log says (ADR-0026, ADR-0042). */
export type SummaryPart = { text: string; sources: { number: number; text: string }[] };

/** What Save and Edit take: the parts that rest on the log. An idea is not part of the record. */
export const summaryText = (parts: SummaryPart[]) =>
  parts
    .filter((part) => part.sources.length > 0)
    .map((part) => part.text)
    .join("\n\n");
