import { useEffect, useState } from "react";
import { setStep, useCrucible } from "../model/store";
import { OUTCOME_LABEL, POSTURE_LABEL, fullHp, type FighterState } from "../model/types";
import styles from "./Crucible.module.css";

const STATUS: Record<FighterState["status"], string | null> = { ok: null, down: "Down", stable: "Stable", dead: "Dead", fled: "Fled" };

/** One fight, turn by turn: who stands where in initiative, and what each turn did and why. */
export function ReplayView() {
  const draft = useCrucible((state) => state.draft)!;
  const { fight, index, label } = useCrucible((state) => state.replay)!;
  const rules = useCrucible((state) => state.rules);
  const step = useCrucible((state) => state.step);
  const [playing, setPlaying] = useState(false);
  const total = fight.events.length;
  const now = fight.events[Math.max(0, step - 1)];

  const toggle = () => {
    if (live) return setPlaying(false);
    // Play at the end starts the fight over.
    if (step >= total) setStep(0);
    setPlaying(true);
  };
  // Play stops by itself at the last turn.
  const live = playing && step < total;
  useEffect(() => {
    if (!live) return;
    const timer = window.setTimeout(() => setStep(step + 1), 900);
    return () => window.clearTimeout(timer);
  }, [live, step]);

  // Names and full HP from the setup; Goblin ×4 is goblin-1 to goblin-4 in the log.
  const fighters = new Map<string, { name: string; hp: number; side: string }>();
  for (const c of draft.combatants) {
    const hp = fullHp(c);
    if (c.count === 1) fighters.set(c.key, { name: c.name, hp, side: c.side });
    else for (let n = 1; n <= c.count; n++) fighters.set(`${c.key}-${n}`, { name: `${c.name} ${n}`, hp, side: c.side });
  }
  const state = new Map((now?.state ?? []).map((s) => [s.key, s]));
  const shown = fight.events.slice(0, step).reverse();

  return (
    <div className={styles.replay}>
      <section className={styles.card} aria-label="Initiative">
        <div className={styles.cardHead}>
          <h2 className={styles.cardTitle} style={{ fontSize: 17 }}>
            Round {now?.round ?? 1} · fight {index + 1}
            {label ? `, ${label.toLowerCase()}` : ""}
          </h2>
          <span className={styles.meta}>Initiative</span>
        </div>
        {fight.order.map(({ key, initiative }) => {
          const who = fighters.get(key);
          const s = state.get(key);
          const hp = s?.hp ?? who?.hp ?? 0;
          const max = who?.hp ?? 1;
          const tag = s ? STATUS[s.status] : null;
          const acting = who?.name === now?.actor;
          const out = s?.status === "dead" || s?.status === "fled";
          const colour = hp > 0 && hp <= max / 2 ? "var(--outcome-drop)" : who?.side === "party" ? "var(--side-party)" : "var(--side-foes)";
          return (
            <div key={key} className={[styles.spineRow, acting && styles.spineActing, out && styles.spineOut].filter(Boolean).join(" ")} aria-current={acting ? "step" : undefined}>
              <span className={styles.init}>{initiative}</span>
              <span className={styles.rowText}>
                <span style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                  <span className={styles.rowName} style={acting ? { color: "var(--accent)" } : undefined}>
                    {who?.name ?? key}
                  </span>
                  <span style={{ display: "flex", gap: 6, alignItems: "center" }}>
                    {tag && <span className={styles.tag}>{tag}</span>}
                    <span className={styles.mono}>
                      {hp} / {max}
                    </span>
                  </span>
                </span>
                <span className={styles.bar}>
                  <span className={styles.barFill} style={{ display: "block", width: `${Math.round((Math.max(0, hp) / max) * 100)}%`, background: colour }} />
                </span>
              </span>
            </div>
          );
        })}
      </section>
      <div style={{ display: "flex", flexDirection: "column", gap: 12, minWidth: 0 }}>
        <section className={styles.card} aria-label="What happened" aria-live="polite">
          <div className={styles.log}>
            {shown.length ? (
              shown.map((e, i) => (
                <div key={`${step}-${i}`} className={i === 0 ? styles.eventNow : styles.event}>
                  <div className={styles.eventHead}>
                    <p className={styles.eventText}>{e.text}</p>
                    <span className={styles.meta} style={{ whiteSpace: "nowrap" }}>
                      {e.actor ? `R${e.round} · ${e.actor}` : e.round ? `Round ${e.round}` : "Start"}
                    </span>
                  </div>
                  {e.dice && <span className={styles.mono}>{e.dice}</span>}
                  {i === 0 && e.options.length > 1 && (
                    <span className={styles.meta}>
                      Why: {e.options[0].label} scored {e.options[0].score.toFixed(0)}, over {e.options
                        .slice(1)
                        .map((o) => `${o.label} ${o.score.toFixed(0)}`)
                        .join(" and ")}
                    </span>
                  )}
                </div>
              ))
            ) : (
              <p className={styles.meta}>Press play to start the fight.</p>
            )}
          </div>
        </section>
        <section className={styles.card} aria-label="Replay controls">
          <div className={styles.controls}>
            <button type="button" className={styles.button} aria-label="Previous turn" onClick={() => setStep(step - 1)} disabled={step <= 0}>
              ‹
            </button>
            <button type="button" className={styles.primary} aria-label={live ? "Pause" : "Play"} onClick={toggle}>
              {live ? "❚❚" : "▶"}
            </button>
            <button type="button" className={styles.button} aria-label="Next turn" onClick={() => setStep(step + 1)} disabled={step >= total}>
              ›
            </button>
            <input className={styles.slider} type="range" min={0} max={total} value={step} aria-label="Turn" onChange={(e) => setStep(Number(e.target.value))} />
            <span className={styles.mono}>
              Turn {step} of {total}
            </span>
          </div>
        </section>
        <p className={styles.meta} style={{ margin: 0 }}>
          {rules === "traveller" ? "" : `${POSTURE_LABEL[draft.posture]} party · `}
          {OUTCOME_LABEL[fight.outcome]} in {fight.rounds} rounds · seed {fight.seed.toString(16)}. Same seed, same fight, every time.
        </p>
      </div>
    </div>
  );
}
