import { useState } from "react";
import { ALL_PAGES, type Pages } from "../model/types";
import styles from "./Adventure.module.css";

type PageRangeProps = {
  /** The file's page count; null for a file without pages, which is read whole. */
  count: number | null;
  /** The range the last check used. */
  start: Pages;
  label: string;
  onCheck: (pages: Pages) => void;
};

const pageOf = (typed: string) => (typed.trim() === "" ? null : Number(typed));

/** Starts a check, of the whole file or of some of its pages. */
export function PageRange({ count, start, label, onCheck }: PageRangeProps) {
  const [some, setSome] = useState(start.from !== null || start.to !== null);
  const [from, setFrom] = useState(String(start.from ?? 1));
  const [to, setTo] = useState(String(start.to ?? count ?? ""));
  const pages: Pages = some ? { from: pageOf(from), to: pageOf(to) } : ALL_PAGES;
  const wrong =
    some &&
    ([pages.from, pages.to].some((page) => page !== null && (!Number.isInteger(page) || page < 1 || page > (count ?? page)))
      ? `This file has pages 1 to ${count}.`
      : pages.from !== null && pages.to !== null && pages.from > pages.to
        ? "The first page must come before the last one."
        : null);
  return (
    <form
      className={styles.start}
      onSubmit={(event) => {
        event.preventDefault();
        if (!wrong) onCheck(pages);
      }}
    >
      {count !== null && count > 1 && (
        <fieldset className={styles.range}>
          <legend>What to read</legend>
          <label>
            <input type="radio" name="pages" checked={!some} onChange={() => setSome(false)} />
            The whole file, {count} pages
          </label>
          <label>
            <input type="radio" name="pages" checked={some} onChange={() => setSome(true)} />
            Only some pages
          </label>
          {some && (
            <div className={styles.rangePages}>
              <label>
                From
                <input type="number" inputMode="numeric" min={1} max={count} value={from} aria-invalid={Boolean(wrong)} onChange={(event) => setFrom(event.target.value)} />
              </label>
              <label>
                to
                <input type="number" inputMode="numeric" min={1} max={count} value={to} aria-invalid={Boolean(wrong)} onChange={(event) => setTo(event.target.value)} />
              </label>
              {wrong && (
                <span className={styles.wrong} role="alert">
                  {wrong}
                </span>
              )}
            </div>
          )}
        </fieldset>
      )}
      <button type="submit" className={styles.primary} disabled={Boolean(wrong)}>
        {label}
      </button>
    </form>
  );
}
