import { Fragment, useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import styles from "./Combobox.module.css";
import { matching, type ComboboxOption } from "./filter";

export type { ComboboxOption };

interface ComboboxProps {
  /** Ties the field to a `<label htmlFor>`; without one, pass `aria-label`. */
  id?: string;
  "aria-label"?: string;
  value: string;
  options: ComboboxOption[];
  /** The choice for "nothing picked" (value ""), e.g. "No one". */
  emptyLabel?: string;
  /** Shown while nothing is picked; defaults to `emptyLabel`. */
  placeholder?: string;
  className?: string;
  onChange: (value: string) => void;
}

/** Clears the field's focus ring. */
const GAP = 6;
const EDGE = 8;
const MAX_HEIGHT = 300;
const MIN_WIDTH = 220;

/** A picker for lists that grow: type to narrow, arrows and Enter or a tap to pick. Leaving
 *  without picking keeps the earlier choice. Short fixed lists stay a native select. */
export function Combobox({ id, "aria-label": ariaLabel, value, options, emptyLabel, placeholder = emptyLabel, className, onChange }: ComboboxProps) {
  const listId = useId();
  const input = useRef<HTMLInputElement>(null);
  const popup = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  /** What the GM typed; null until they type, so opening shows the whole list. */
  const [query, setQuery] = useState<string | null>(null);
  const [active, setActive] = useState(-1);

  const chosen = value === "" ? undefined : options.find((option) => option.value === value);
  const all = emptyLabel === undefined ? options : [{ value: "", label: emptyLabel }, ...options];
  const shown = matching(all, query ?? "");
  const optionId = (at: number) => `${listId}-${at}`;

  const show = () => {
    if (open) return;
    setOpen(true);
    setActive(all.findIndex((option) => option.value === (chosen?.value ?? "")));
  };
  const close = () => {
    setOpen(false);
    setQuery(null);
    setActive(-1);
  };
  const pick = (option: ComboboxOption | undefined) => {
    close();
    if (option && option.value !== value) onChange(option.value);
  };

  const place = useCallback(() => {
    const box = popup.current;
    if (!input.current || !box) return;
    const field = input.current.getBoundingClientRect();
    // The visual viewport leaves out a phone's on-screen keyboard.
    const view = window.visualViewport;
    const top = view?.offsetTop ?? 0;
    const bottom = top + (view?.height ?? window.innerHeight);
    const below = bottom - field.bottom - GAP - EDGE;
    const above = field.top - top - GAP - EDGE;
    const up = below < Math.min(MAX_HEIGHT, box.scrollHeight) && above > below;
    const width = Math.min(Math.max(field.width, MIN_WIDTH), window.innerWidth - 2 * EDGE);
    box.style.width = `${width}px`;
    box.style.maxHeight = `${Math.max(0, Math.min(MAX_HEIGHT, up ? above : below))}px`;
    box.style.left = `${Math.max(EDGE, Math.min(field.left, window.innerWidth - width - EDGE))}px`;
    box.style.top = up ? "auto" : `${field.bottom + GAP}px`;
    box.style.bottom = up ? `${window.innerHeight - field.top + GAP}px` : "auto";
  }, []);

  // The top layer keeps the list clear of scrolling panels and stacking contexts.
  useLayoutEffect(() => {
    if (!open) return;
    popup.current?.showPopover?.();
  }, [open]);

  useLayoutEffect(() => {
    if (open) place();
  }, [open, shown.length, place]);

  useEffect(() => {
    if (!open) return;
    window.addEventListener("scroll", place, true);
    window.addEventListener("resize", place);
    window.visualViewport?.addEventListener("resize", place);
    return () => {
      window.removeEventListener("scroll", place, true);
      window.removeEventListener("resize", place);
      window.visualViewport?.removeEventListener("resize", place);
    };
  }, [open, place]);

  useEffect(() => {
    if (open && active >= 0) document.getElementById(`${listId}-${active}`)?.scrollIntoView?.({ block: "nearest" });
  }, [open, active, listId]);

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!open) return show();
      if (shown.length === 0) return;
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActive(active < 0 && step < 0 ? shown.length - 1 : (active + step + shown.length) % shown.length);
    } else if (event.key === "Enter") {
      // Never submits the form around it: Enter opens the list or picks from it.
      event.preventDefault();
      if (!open) show();
      else if (shown[active]) pick(shown[active]);
    } else if (event.key === "Escape" && open) {
      event.preventDefault();
      event.stopPropagation(); // the Quillbert panel closes on Escape too
      close();
    } else if (event.key === "Tab" && open) {
      pick(shown[active]);
    }
  };

  return (
    <span className={className ? `${styles.field} ${className}` : styles.field}>
      <input
        ref={input}
        id={id}
        className={styles.input}
        role="combobox"
        aria-label={ariaLabel}
        aria-expanded={open}
        aria-autocomplete="list"
        aria-controls={open && shown.length > 0 ? listId : undefined}
        aria-activedescendant={open && active >= 0 ? optionId(active) : undefined}
        autoComplete="off"
        spellCheck={false}
        placeholder={placeholder}
        value={query ?? chosen?.label ?? ""}
        onClick={(event) => {
          if (!open) event.currentTarget.select();
          show();
        }}
        onChange={(event) => {
          const text = event.target.value;
          setOpen(true);
          setQuery(text);
          setActive(matching(all, text).length > 0 ? 0 : -1);
        }}
        onKeyDown={onKeyDown}
        onBlur={close}
      />
      <svg className={styles.chevron} width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M3 4.5 6 7.5l3-3" />
      </svg>
      {open && (
        // Pressing in the list must not take focus from the field: losing it closes the list.
        <div ref={popup} popover="manual" className={styles.popup} onMouseDown={(event) => event.preventDefault()}>
          {shown.length === 0 ? (
            <p className={styles.none} role="status">
              No match for “{query?.trim()}”
            </p>
          ) : (
            <div id={listId} role="listbox" aria-label="Choices">
              {sections(shown).map(({ group, from, items }) => {
                const rows = items.map((option, offset) => {
                  const at = from + offset;
                  return (
                    <div
                      key={option.value}
                      id={optionId(at)}
                      role="option"
                      aria-selected={option.value === (chosen?.value ?? "")}
                      className={[styles.option, at === active && styles.active, option.value === "" && styles.empty].filter(Boolean).join(" ")}
                      onMouseMove={() => active !== at && setActive(at)}
                      onClick={() => pick(option)}
                    >
                      {option.label}
                    </div>
                  );
                });
                if (!group) return <Fragment key="">{rows}</Fragment>;
                return (
                  <div key={group} role="group" aria-label={group}>
                    <div className={styles.group} aria-hidden>
                      {group}
                    </div>
                    {rows}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </span>
  );
}

function sections(options: ComboboxOption[]) {
  const found: { group?: string; from: number; items: ComboboxOption[] }[] = [];
  options.forEach((option, at) => {
    const last = found.at(-1);
    if (last && last.group === option.group) last.items.push(option);
    else found.push({ group: option.group, from: at, items: [option] });
  });
  return found;
}
