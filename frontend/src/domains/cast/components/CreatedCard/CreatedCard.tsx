import { useQueryClient } from "@tanstack/react-query";
import { useState, type CSSProperties } from "react";
import { PlaceLink } from "../../../../lib/PlaceLink";
import { charactersKey, uploadPortrait, useCharacter, usePortrait } from "../../api/characters";
import { useDraftInbox } from "../../model/assistantDraft";
import { RELATIONSHIP_TONE } from "../../model/types";
import { PortraitGenerator } from "../PortraitGenerator";
import { errorMessage } from "../RecordPage";
import styles from "./CreatedCard.module.css";

/** Longest bio shown on the card before it is cut at a word. */
const BIO_CHARS = 180;

function short(text: string) {
  if (text.length <= BIO_CHARS) return text;
  return `${text.slice(0, text.lastIndexOf(" ", BIO_CHARS) > 0 ? text.lastIndexOf(" ", BIO_CHARS) : BIO_CHARS)}…`;
}

/** The NPC a chat reply drafted, once the GM created it (ADR-0037). Renders nothing until then.
 *  Reads the saved record, so it shows what the GM kept, not what Quillbert proposed. Without a
 *  portrait it offers to generate one (ADR-0036), open at once if the GM asked for one. */
export function CreatedCard(props: { campaignId: string; origin: string; onLeave: () => void }) {
  const { campaignId, origin, onLeave } = props;
  const id = useDraftInbox((state) => state.created[origin] ?? null);
  const asked = useDraftInbox((state) => state.portraitAsked[origin] ?? false);
  const character = useCharacter(campaignId, id).data;
  const portrait = usePortrait(character?.portraitUrl ?? null).data;
  const queryClient = useQueryClient();
  // The generator opens by itself when the GM asked for a portrait in the chat (ADR-0037).
  const [generating, setGenerating] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (!id || !character) return null;
  const showGenerator = !character.portraitUrl && (generating ?? asked);

  // A kept draft is uploaded with the AI-generated mark (ADR-0036); nothing is stored before.
  const use = async (file: File) => {
    setError(null);
    try {
      await uploadPortrait(campaignId, id, file, true);
      await queryClient.invalidateQueries({ queryKey: charactersKey(campaignId) });
      setGenerating(false);
    } catch (failure) {
      setError(`The portrait was not saved. ${errorMessage(failure)}`);
    }
  };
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
      {showGenerator && <PortraitGenerator campaignId={campaignId} characterId={id} onUse={(file) => void use(file)} />}
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
      <div className={styles.actions}>
        <PlaceLink to={`${character.isPlayer ? "players" : "npcs"}/${character.id}`} className={styles.open} onClick={onLeave}>
          Open {character.name}
        </PlaceLink>
        {!character.portraitUrl && !showGenerator && (
          <button type="button" className={styles.open} onClick={() => setGenerating(true)}>
            Generate portrait
          </button>
        )}
      </div>
    </article>
  );
}
