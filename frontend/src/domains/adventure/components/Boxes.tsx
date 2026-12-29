import type { ReactNode } from "react";
import styles from "./Written.module.css";

const glyph = { width: 15, height: 15, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.6, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true } as const;

/** Text for the players. Its speaker, its words and the reading face tell it from the GM's box,
 *  not colour alone (AC-019). `htmlFor` ties the label to a field inside. */
export function ReadAloud({ htmlFor, children }: { htmlFor?: string; children: ReactNode }) {
  return (
    <div className={styles.aloud}>
      <Label htmlFor={htmlFor} className={styles.aloudLabel}>
        <svg {...glyph}>
          <path d="M4 10v4h3l5 4V6L7 10zM16 9.5a4 4 0 0 1 0 5M18.5 7a8 8 0 0 1 0 10" />
        </svg>
        Read aloud
      </Label>
      {children}
    </div>
  );
}

/** Text the players must not hear, behind a lock. */
export function OnlyForYou({ title, note, htmlFor, children }: { title?: string; note?: string; htmlFor?: string; children: ReactNode }) {
  return (
    <div className={styles.secret}>
      <Label htmlFor={htmlFor} className={styles.secretLabel}>
        <svg {...glyph}>
          <rect x="5" y="11" width="14" height="9" rx="2" />
          <path d="M8 11V8a4 4 0 0 1 8 0v3" />
        </svg>
        {title ? `Only for you: ${title}` : "Only for you"}
      </Label>
      {note && <p className={styles.hint}>{note}</p>}
      {children}
    </div>
  );
}

const Label = ({ htmlFor, className, children }: { htmlFor?: string; className: string; children: ReactNode }) =>
  htmlFor ? (
    <label htmlFor={htmlFor} className={className}>
      {children}
    </label>
  ) : (
    <p className={className}>{children}</p>
  );
