import { useRef, type KeyboardEvent } from "react";
import { useReduceMotion, useTheme, type ThemeChoice } from "../../lib/theme";
import { Card, SectionTitle } from "../../ui/components";
import form from "../../ui/form/form.module.css";
import styles from "./AppearanceSettings.module.css";

const CHOICES: { id: ThemeChoice; label: string; preview: string }[] = [
  { id: "dark", label: "Dark", preview: styles.dark },
  { id: "light", label: "Light", preview: styles.light },
  { id: "system", label: "Match device", preview: styles.system },
];

/** Settings → Appearance (#193). Both settings stay on this device. */
export function AppearanceSettings() {
  const { choice, setChoice } = useTheme();
  const [reduce, setReduce] = useReduceMotion();
  const refs = useRef<Partial<Record<ThemeChoice, HTMLButtonElement | null>>>({});

  // A radio group: arrows move the choice, and only the chosen card is in the tab order.
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const index = CHOICES.findIndex((item) => item.id === choice);
    const next = CHOICES[(index + step + CHOICES.length) % CHOICES.length].id;
    setChoice(next);
    refs.current[next]?.focus();
  };

  return (
    <div className={styles.stack}>
      <Card className={form.card}>
        <SectionTitle id="theme-title">Theme</SectionTitle>
        <div role="radiogroup" aria-labelledby="theme-title" className={styles.choices} onKeyDown={onKeyDown}>
          {CHOICES.map((item) => (
            <button
              key={item.id}
              ref={(node) => {
                refs.current[item.id] = node;
              }}
              type="button"
              role="radio"
              aria-checked={choice === item.id}
              tabIndex={choice === item.id ? 0 : -1}
              className={styles.choice}
              onClick={() => setChoice(item.id)}
            >
              <span className={[styles.preview, item.preview].join(" ")} aria-hidden>
                <span className={styles.bar} />
                <span className={styles.line} />
                <span className={styles.line2} />
              </span>
              <span className={styles.label}>
                {item.label}
                <span className={styles.dot} aria-hidden />
              </span>
            </button>
          ))}
        </div>
        <p className={form.hint}>Saved on this device. Match device follows your system setting as it changes.</p>
      </Card>
      <Card className={styles.motion}>
        <div>
          <div className={styles.motionTitle} id="motion-title">
            Reduce motion
          </div>
          <p className={form.hint}>Calms the streaming ink, card animations and the background. Your device setting is followed when this is off.</p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={reduce}
          aria-labelledby="motion-title"
          className={styles.switch}
          onClick={() => setReduce(!reduce)}
        >
          <span className={styles.knob} />
        </button>
      </Card>
    </div>
  );
}
