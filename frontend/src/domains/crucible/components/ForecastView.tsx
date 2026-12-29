import { isStale, replay, run, setPostureByHand, showTab, useCrucible } from "../model/store";
import { OUTCOMES, OUTCOME_LABEL, POSTURES, POSTURE_LABEL, type Outcome } from "../model/types";
import styles from "./Crucible.module.css";

/** Best to worst, so the field reads as one sweep from green to the rings at its end. */
const ORDER: Record<Outcome, number> = { clean: 0, drop: 1, stalled: 2, death: 3, tpk: 4 };

const pts = (low: number, high: number) => `±${(((high - low) / 2) * 100).toFixed(1)} pts`;

const inWords = (names: string[]) => (names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0]);

/** The fight field: one dot per fight, the counts under it, and the kept fights (ADR-0038). */
export function ForecastView() {
  const state = useCrucible();
  const forecast = state.forecast!;
  const stale = isStale(state);
  const dots = forecast.outcomes.map((outcome, index) => ({ outcome, index })).sort((a, b) => ORDER[a.outcome] - ORDER[b.outcome] || a.index - b.index);
  const shown = OUTCOMES.filter((o) => o !== "stalled" || forecast.counts.stalled.n > 0);
  const seed = forecast.baseSeed.toString(16);
  return (
    <>
      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: 12, alignItems: "center" }}>
        <p className={styles.headline}>
          Out of {forecast.fights.toLocaleString("en")} fights the party wins <strong>{forecast.wins}</strong>.{" "}
          {forecast.deaths ? (
            <>
              A PC dies in <strong className={styles.deaths}>{forecast.deaths}</strong>.
            </>
          ) : (
            "No PC dies."
          )}
          {forecast.counts.tpk.n > 0 && (
            <>
              {" "}
              The whole party goes down in <strong className={styles.deaths}>{forecast.counts.tpk.n}</strong>.
            </>
          )}
        </p>
        <div className={styles.actions}>
          <button type="button" className={styles.button} onClick={() => showTab("setup")}>
            Edit encounter
          </button>
          <button type="button" className={styles.primary} disabled={state.running} onClick={() => void run()}>
            {state.running ? "Running…" : "Run again"}
          </button>
        </div>
      </div>
      {forecast.leftOut.length > 0 && (
        <p className={styles.banner} role="note">
          {inWords(forecast.leftOut)} fought without some of their spells, named under Not modelled. The party may do better at the table than these odds say.
        </p>
      )}
      {stale && (
        <p className={styles.banner} role="status">
          The setup changed since this ran. These odds are for the old setup; run again to update them.
        </p>
      )}
      {forecast.engineChanged && (
        <p className={styles.banner} role="status">
          This encounter last ran on another engine version. Same seed, new engine: the numbers can differ.
        </p>
      )}
      <div className={styles.actions}>
        {state.rules !== "traveller" && (
          <>
            <span className={styles.meta}>Party posture</span>
            <div className={styles.segment} role="radiogroup" aria-label="Party posture">
              {POSTURES.map((p) => (
                <button key={p} type="button" role="radio" aria-checked={state.draft?.posture === p} className={state.draft?.posture === p ? styles.segOn : styles.seg} onClick={() => setPostureByHand(p)}>
                  {POSTURE_LABEL[p]}
                </button>
              ))}
            </div>
          </>
        )}
        <span className={styles.meta}>
          {forecast.medianRounds} rounds median ({forecast.roundsLow} to {forecast.roundsHigh}) · seed {seed} · engine {forecast.engineVersion}
        </span>
      </div>
      <section className={styles.card} aria-label="Fight field">
        <div
          className={styles.field1000}
          role="group"
          aria-label={`${forecast.fights} fights, best first: ${shown.map((o) => `${forecast.counts[o].n} ${OUTCOME_LABEL[o]}`).join(", ")}. Choose a fight to replay it.`}
        >
          {dots.map(({ outcome, index }) => (
            <button
              key={index}
              type="button"
              className={`${styles.dot} ${styles[outcome]}`}
              title={`Fight ${index + 1}: ${OUTCOME_LABEL[outcome]}`}
              aria-label={`Fight ${index + 1}, ${OUTCOME_LABEL[outcome]}`}
              tabIndex={-1}
              onClick={() => void replay(index)}
            />
          ))}
        </div>
        <div className={styles.legend}>
          {shown.map((o) => (
            <div key={o} className={styles.legendItem}>
              <span className={`${styles.swatch} ${styles[o]}`} aria-hidden="true" />
              <span>
                <span className={styles.big}>{forecast.counts[o].n}</span>
                <br />
                <span className={styles.meta}>{OUTCOME_LABEL[o]}</span>
                <br />
                <span className={styles.mono}>{pts(forecast.counts[o].low, forecast.counts[o].high)}</span>
              </span>
            </div>
          ))}
        </div>
      </section>
      <div className={styles.keptRow}>
        {forecast.kept.map((k) => (
          <button key={k.label} type="button" className={state.replay?.index === k.index ? styles.keptOn : styles.kept} onClick={() => void replay(k.index, k.label)}>
            <span className={styles.keptTitle}>
              {k.label}
              <span className={styles.mono}>Fight {k.index + 1}</span>
            </span>
            <span>
              {OUTCOME_LABEL[k.outcome][0].toUpperCase() + OUTCOME_LABEL[k.outcome].slice(1)}, {k.rounds} {k.rounds === 1 ? "round" : "rounds"}
            </span>
            <span className={styles.link}>Replay</span>
          </button>
        ))}
      </div>
      <div className={styles.chips}>
        <span className={styles.meta}>Not modelled</span>
        {forecast.notModelled.map((t) => (
          <span key={t} className={styles.tag}>
            {t}
          </span>
        ))}
      </div>
      {forecast.assumptions.map((a) => (
        <p key={a} className={styles.meta} style={{ margin: 0 }}>
          Assumed: {a}
        </p>
      ))}
    </>
  );
}
