import { useState } from "react";
import { Combobox } from "../../../../ui/components";
import type { Sheet, SheetField, StatRow, Stats, StatValue } from "../../model/types";
import { ratingGroups } from "./ratingGroups";
import styles from "./StatBlock.module.css";

type Scalar = number | string | undefined;

/** One value of the sheet, typed over in place; clearing it removes the value. */
function Cell({ field, value, onChange }: { field: SheetField; value: Scalar; onChange: (value: Scalar) => void }) {
  return field.type === "int" ? (
    <input
      className={styles.input}
      type="number"
      inputMode="numeric"
      step={1}
      min={field.min}
      max={field.max}
      value={value ?? ""}
      placeholder="—"
      aria-label={field.label}
      onChange={(event) => onChange(event.target.value === "" ? undefined : Number(event.target.value))}
    />
  ) : (
    // A textarea so long text wraps instead of being cut off; it still holds one line of meaning.
    <textarea
      className={styles.input}
      rows={1}
      maxLength={2000}
      value={value ?? ""}
      placeholder="—"
      aria-label={field.label}
      onChange={(event) => onChange(event.target.value.replace(/\n/g, " ") || undefined)}
    />
  );
}

/** A repeating field, such as skills with a speciality: one row per entry. */
function Rows({ field, rows, onChange }: { field: SheetField; rows: StatRow[]; onChange: (rows: StatRow[]) => void }) {
  const columns = field.itemFields ?? [];
  const setCell = (index: number, key: string, value: Scalar) =>
    onChange(
      rows.map((row, at) => {
        if (at !== index) return row;
        const { [key]: _dropped, ...rest } = row;
        return value === undefined ? rest : { ...rest, [key]: value };
      }),
    );
  return (
    <div className={styles.list}>
      <div className={styles.grid}>
        <table className={styles.table}>
          <thead>
            <tr>
              {columns.map((column) => (
                <th key={column.key} scope="col" className={column.type === "int" ? styles.num : undefined}>
                  {column.label}
                </th>
              ))}
              <td />
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td className={styles.empty} colSpan={columns.length + 1}>
                  None yet
                </td>
              </tr>
            )}
            {rows.map((row, index) => (
              // Rows have no identity of their own; the index is stable while one is edited.
              <tr key={index}>
                {columns.map((column) => (
                  <td key={column.key} className={column.type === "int" ? styles.num : undefined}>
                    <Cell field={column} value={row[column.key]} onChange={(value) => setCell(index, column.key, value)} />
                  </td>
                ))}
                <td className={styles.tool}>
                  <button
                    type="button"
                    className={styles.remove}
                    aria-label={`Remove ${field.label} row ${index + 1}`}
                    onClick={() => onChange(rows.filter((_, at) => at !== index))}
                  >
                    <svg width="12" height="12" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden>
                      <path d="M3.5 3.5l7 7M10.5 3.5l-7 7" strokeLinecap="round" />
                    </svg>
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <button type="button" className={styles.addRow} onClick={() => onChange([...rows, {}])}>
        <svg width="12" height="12" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden>
          <path d="M7 2.5v9M2.5 7h9" strokeLinecap="round" />
        </svg>
        Add {field.label.toLowerCase()}
      </button>
    </div>
  );
}

// Past this many numbers a section is a rated list, such as every skill, not a row of tiles.
const TILES_MAX = 12;

type StatBlockProps = {
  sheet: Sheet;
  stats: Stats;
  onChange: (stats: Stats) => void;
  /** Hide sections with nothing in them behind an Add button, so the block shows only what the
   *  record has, and always its weapons or attacks. Off for a new record, where every section is a place to type. */
  hideEmpty?: boolean;
  /** The modifier a tile's score gives, such as a D&D ability's; shown above the score.
   *  null for a tile that has none. */
  modifier?: (field: SheetField, score: number | undefined) => string | null;
};

/** The stat block of a character, laid out by the campaign system's sheet (ADR-0030): one card per
 *  section in the sheet's order. A few numbers are tiles, many are a rated list, text is a
 *  labelled field and a repeating field is a table. */
const has = (value: unknown) => value !== undefined && value !== null && value !== "";

/** A long rated list, such as every Traveller skill: only what the character has, an Add picker
 *  for the rest, and "Show all" for the paper-sheet view. */
function Ratings(props: { fields: SheetField[]; values: Stats[string]; onSet: (key: string, value: Scalar) => void }) {
  const { fields, values, onSet } = props;
  const [all, setAll] = useState(false);
  const groups = ratingGroups(fields);
  const shown = all ? groups : groups.filter((group) => group.some(({ field }) => has(values[field.key])));
  const missing = fields.filter((field) => !has(values[field.key]));
  return (
    <>
      {shown.length > 0 ? (
        <div className={styles.ratings}>
          {shown.map((group) => (
            <div key={group[0].field.key} className={styles.ratingGroup}>
              {group
                .filter(({ field }, at) => all || at === 0 || has(values[field.key]))
                .map(({ field, label }) => (
                  <label key={field.key} className={field === group[0].field ? styles.rating : styles.speciality}>
                    <span className={styles.ratingLabel}>{label}</span>
                    <Cell field={field} value={values[field.key] as Scalar} onChange={(value) => onSet(field.key, value)} />
                  </label>
                ))}
            </div>
          ))}
        </div>
      ) : (
        <p className={styles.empty}>None yet</p>
      )}
      <div className={styles.ratingTools}>
        {!all && missing.length > 0 && (
          <Combobox
            className={styles.addPick}
            aria-label="Add"
            value=""
            placeholder="+ Add…"
            options={missing.map(({ key, label }) => ({ value: key, label }))}
            onChange={(key) => {
              const field = fields.find((candidate) => candidate.key === key);
              if (field) onSet(field.key, field.min ?? 0);
            }}
          />
        )}
        <button type="button" className={styles.addRow} onClick={() => setAll(!all)}>
          {all ? "Show only theirs" : `Show all ${fields.length}`}
        </button>
      </div>
    </>
  );
}

export function StatBlock({ sheet, stats, onChange, hideEmpty = false, modifier }: StatBlockProps) {
  // Empty sections the GM opened to fill in; they stay open until the page closes.
  const [opened, setOpened] = useState<string[]>([]);
  const set = (section: string, key: string, value: StatValue | undefined) => {
    const { [key]: _dropped, ...rest } = stats[section] ?? {};
    onChange({ ...stats, [section]: value === undefined ? rest : { ...rest, [key]: value } });
  };
  // Stats saved before the sheet existed can hold any shape here (ADR-0030 NEG-002);
  // what does not fit is shown as empty, never allowed to break the page.
  const valuesOf = (key: string) => {
    const saved: unknown = stats[key];
    return (saved && typeof saved === "object" && !Array.isArray(saved) ? saved : {}) as Stats[string];
  };
  const filled = (key: string) =>
    Object.values(valuesOf(key)).some((value) => (Array.isArray(value) ? value.length > 0 : has(value)));
  // Weapons and attacks: an empty table there says the character cannot fight yet.
  const armed = (section: Sheet["sections"][number]) => section.fields.some((field) => field.itemFields?.some((column) => column.key === "damage"));
  const shown = sheet.sections.filter((section) => !hideEmpty || armed(section) || filled(section.key) || opened.includes(section.key));
  const hidden = sheet.sections.filter((section) => !shown.includes(section));
  return (
    <article className={styles.block} aria-label="Stat block">
      {shown.length === 0 && <p className={styles.empty}>Nothing on the sheet yet.</p>}
      {shown.map((section, at) => {
        const values = valuesOf(section.key);
        const numbers = section.fields.filter((field) => field.type === "int");
        const texts = section.fields.filter((field) => field.type === "text");
        const rated = numbers.length > TILES_MAX;
        return (
          <section key={section.key} className={styles.section} aria-label={section.label}>
            {at > 0 && <div className={styles.rule} aria-hidden />}
            <h3 className={styles.heading}>{section.label}</h3>
            {numbers.length > 0 && !rated && (
              <div className={styles.tiles}>
                {numbers.map((field) => {
                  const score = values[field.key];
                  const shift = modifier?.(field, typeof score === "number" ? score : undefined);
                  return (
                    <label key={field.key} className={styles.tile} title={shift != null ? field.label : undefined}>
                      {/* The field names itself with the full label, so a screen reader never hears STR. */}
                      <span className={styles.key} aria-hidden>
                        {shift != null ? (
                          <>
                            <span className={styles.full}>{field.label}</span>
                            <span className={styles.short}>{field.key.slice(0, 3)}</span>
                          </>
                        ) : (
                          field.label
                        )}
                      </span>
                      {shift != null && (
                        <span className={styles.modifier} aria-hidden>
                          {shift}
                        </span>
                      )}
                      <Cell field={field} value={score as Scalar} onChange={(value) => set(section.key, field.key, value)} />
                    </label>
                  );
                })}
              </div>
            )}
            {rated && <Ratings fields={numbers} values={values} onSet={(key, value) => set(section.key, key, value)} />}
            {texts.length > 0 && (
              <div className={styles.facts}>
                {texts.map((field) => (
                  <label key={field.key} className={styles.fact}>
                    <span className={styles.factLabel}>{field.label}</span>
                    <Cell field={field} value={values[field.key] as Scalar} onChange={(value) => set(section.key, field.key, value)} />
                  </label>
                ))}
              </div>
            )}
            {section.fields
              .filter((field) => field.type === "list")
              .map((field) => (
                <Rows
                  key={field.key}
                  field={field}
                  rows={Array.isArray(values[field.key]) ? (values[field.key] as StatRow[]) : []}
                  onChange={(rows) => set(section.key, field.key, rows.length > 0 ? rows : undefined)}
                />
              ))}
          </section>
        );
      })}
      {hidden.length > 0 && (
        <div className={styles.addSections}>
          <span className={styles.addLabel}>Add to the sheet</span>
          {hidden.map((section) => (
            <button key={section.key} type="button" className={styles.addRow} onClick={() => setOpened([...opened, section.key])}>
              <svg width="12" height="12" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden>
                <path d="M7 2.5v9M2.5 7h9" strokeLinecap="round" />
              </svg>
              {section.label}
            </button>
          ))}
        </div>
      )}
    </article>
  );
}
