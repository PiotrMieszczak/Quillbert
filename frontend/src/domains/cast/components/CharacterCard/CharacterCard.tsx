import type { CSSProperties } from "react";
import { PlaceLink } from "../../../../lib/PlaceLink";
import { Badge } from "../../../../ui/components";
import { usePortrait } from "../../api/characters";
import { RELATIONSHIP_TONE, type Character } from "../../model/types";
import styles from "./CharacterCard.module.css";

/** NPC or player-character card. A player character shows its player and class line.
 *  With `to` the card is one link to the character's own page. */
export function CharacterCard({ character, to, state }: { character: Character; to?: string; state?: unknown }) {
  const { player } = character;
  const portrait = usePortrait(character.portraitUrl).data;
  const level = character.level != null ? `Level ${character.level}` : null;
  const meta = player
    ? [player.playerName && `Played by ${player.playerName}`, level].filter(Boolean)
    : [level, character.location].filter(Boolean);
  // A player with an empty profile falls back to the character's own role.
  const role = (player && [player.race, player.class].filter(Boolean).join(" ")) || character.role;
  return (
    <article className={styles.card} style={{ "--tone": RELATIONSHIP_TONE[character.relationship] } as CSSProperties}>
      <div className={styles.portrait} aria-hidden>
        {portrait ? <img src={portrait} alt="" /> : character.name.charAt(0)}
      </div>
      <div className={styles.body}>
        <h3 className={styles.name}>
          {to ? (
            // Its ::after covers the card, so the whole card opens the detail view.
            <PlaceLink to={to} state={state} className={styles.open}>
              {character.name}
            </PlaceLink>
          ) : (
            character.name
          )}
        </h3>
        {role && <p className={styles.role}>{role}</p>}
        {meta.length > 0 && <p className={styles.meta}>{meta.join(" · ")}</p>}
        {character.tags.length > 0 && (
          <div className={styles.tags}>
            {character.tags.map((tag) => (
              <Badge key={tag}>{tag}</Badge>
            ))}
          </div>
        )}
      </div>
    </article>
  );
}
