import type { CSSProperties } from "react";
import { useCharacter, usePortrait } from "../../api/characters";
import { useDraftInbox } from "../../model/assistantDraft";
import { RELATIONSHIP_TONE } from "../../model/types";
import styles from "./CreatedCard.module.css";

/** Longest bio shown on the card before it is cut at a word. */
const BIO_CHARS = 180;

function short(text: string) {
  if (text.length <= BIO_CHARS) return text;
  return `${text.slice(0, text.lastIndexOf(" ", BIO_CHARS) > 0 ? text.lastIndexOf(" ", BIO_CHARS) : BIO_CHARS)}…`;
}

/** The NPC a chat reply drafted, once the GM created it (ADR-0037). Renders nothing until then.
 *  Reads the saved record, so it shows what the GM kept, not what Quillbert proposed. */
export function CreatedCard(props: { campaignId: string; messageId: string; onOpen: (id: string, isPlayer: boolean) => void }) {
  const { campaignId, messageId, onOpen } = props;
  const id = useDraftInbox((state) => state.created[messageId] ?? null);
  const character = useCharacter(campaignId, id).data;
  const portrait = usePortrait(character?.portraitUrl ?? null).data;
  if (!id || !character) return null;
  return (
    <article className={styles.card} style={{ "--tone": RELATIONSHIP_TONE[character.relationship] } as CSSProperties} aria-label={`Created ${character.name}`}>
      <p className={styles.kicker}>✓ Created {character.isPlayer ? "player character" : "NPC"}</p>
      <div className={styles.head}>
        <div className={styles.portrait} aria-hidden>
          {portrait ? <img src={portrait} alt="" /> : character.name.charAt(0)}
        </div>
        <div className={styles.titles}>
          <h3 className={styles.name}>{character.name}</h3>
          {character.role && <p className={styles.role}>{character.role}</p>}
          <p className={styles.relationship}>
            {character.relationship.charAt(0).toUpperCase() + character.relationship.slice(1)}
          </p>
        </div>
      </div>
      {character.bio && <p className={styles.bio}>{short(character.bio)}</p>}
      <button type="button" className={styles.open} onClick={() => onOpen(character.id, character.isPlayer)}>
        Open {character.name}
      </button>
    </article>
  );
}
