import type { CSSProperties } from "react";
import { PlaceLink } from "../../../../lib/PlaceLink";
import { Badge } from "../../../../ui/components";
import { RELATIONSHIP_TONE, type Faction } from "../../model/types";
import styles from "./FactionCard.module.css";

/** With `to` the card is one link to the faction's own page. */
export function FactionCard({ faction, to }: { faction: Faction; to?: string }) {
  const tone = RELATIONSHIP_TONE[faction.relationship];
  const facts = [
    ["Influence", faction.influence],
    ["Reach", faction.reach],
  ].filter(([, value]) => value);
  return (
    <article className={styles.card} style={{ "--tone": tone } as CSSProperties}>
      <header className={styles.head}>
        <h3 className={styles.name}>
          {to ? (
            // Its ::after covers the card, so the whole card opens the detail view.
            <PlaceLink to={to} className={styles.open}>
              {faction.name}
            </PlaceLink>
          ) : (
            faction.name
          )}
        </h3>
        <Badge tone={tone}>{faction.relationship}</Badge>
      </header>
      {faction.type && <p className={styles.type}>{faction.type}</p>}
      {faction.motto && <blockquote className={styles.motto}>“{faction.motto}”</blockquote>}
      {facts.length > 0 && (
        <dl className={styles.facts}>
          {facts.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      )}
    </article>
  );
}
