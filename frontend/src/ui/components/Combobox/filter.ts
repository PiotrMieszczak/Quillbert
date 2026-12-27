export interface ComboboxOption {
  value: string;
  label: string;
  /** Heading the option is listed under. Options of one group must be next to each other. */
  group?: string;
}

/** Letters that Unicode does not split into a base letter and an accent. */
const PLAIN: Record<string, string> = { ł: "l", đ: "d", ø: "o", ß: "ss", æ: "ae", œ: "oe" };

export const fold = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[łđøßæœ]/g, (letter) => PLAIN[letter]);

/** Options holding every typed word, whatever the case or accents. In each group, those with a
 *  word that starts with the text come first. */
export function matching(options: ComboboxOption[], query: string): ComboboxOption[] {
  const text = fold(query).trim();
  if (!text) return options;
  const words = text.split(/\s+/);
  const groups = [...new Set(options.map((option) => option.group))];
  const rank = (label: string) => (label.startsWith(text) ? 0 : label.split(/[^\p{L}\p{N}]+/u).some((word) => word.startsWith(words[0])) ? 1 : 2);
  return options
    .map((option) => ({ option, label: fold(option.label) }))
    .filter(({ label }) => words.every((word) => label.includes(word)))
    .sort((a, b) => groups.indexOf(a.option.group) - groups.indexOf(b.option.group) || rank(a.label) - rank(b.label))
    .map(({ option }) => option);
}
