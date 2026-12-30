import { useState } from "react";
import { leftOut, makeAdventure, openMade, useAdventureInbox, useAdventures, type Adventure, type Making, type Picked } from "../../domains/adventure";
import type { Campaign } from "../../domains/campaign";
import { useCharacters, useFactions } from "../../domains/cast";
import { useRegions } from "../../domains/regions";
import { useGoTo } from "../../lib/place";
import { PlaceLink } from "../../lib/PlaceLink";
import styles from "./Adventures.module.css";

type MakeAdventureProps = {
  campaign: Campaign;
  documentId: string;
  /** The adventure written here that the file was made from; an uploaded one has none. */
  written: Adventure | null;
  picked: Picked;
  making: Making | null;
};

const count = (many: number, one: string, more: string) => `${many} ${many === 1 ? one : more}`;
const listed = ({ holes, ideas }: Picked) => [holes.length && count(holes.length, "fix", "fixes"), ideas.length && count(ideas.length, "new hook", "new hooks")].filter(Boolean).join(" and ");

/** What to do with a finished check: make the file an adventure, or work the ticked fixes into the
 *  one written here (ADR-0057). Its result opens in the form, and only the form saves. */
export function MakeAdventure({ campaign, documentId, written, picked, making }: MakeAdventureProps) {
  const goTo = useGoTo();
  const [error, setError] = useState<string | null>(null);
  const npcs = useCharacters(campaign.id, { isPlayer: false });
  const party = useCharacters(campaign.id, { isPlayer: true });
  const factions = useFactions(campaign.id);
  const regions = useRegions(campaign.id);
  const lists = [npcs, party, factions, regions];
  const made = making?.status === "made" ? making : null;
  const createdId = useAdventureInbox((state) => (made ? state.created[made.origin] : undefined));
  const created = useAdventures(campaign.id).data?.find(({ id }) => id === createdId);

  if (making?.status === "making") {
    return (
      <div className={styles.bar} role="status">
        <span className={styles.spinner} aria-hidden />
        <span className={styles.barNote}>{written ? "Working the fixes in." : "Making it an adventure, with every scene."} It takes a minute or two. You can use the other pages meanwhile.</span>
      </div>
    );
  }

  const make = () => {
    setError(null);
    void makeAdventure(campaign.id, documentId, written);
  };
  const open = () => {
    // Until every list has loaded, a name that is there would read as missing.
    if (!npcs.data || !party.data || !factions.data || !regions.data) {
      if (lists.some((list) => list.isError)) lists.forEach((list) => void list.refetch());
      return setError("Your people and places are still loading. Try again in a moment.");
    }
    const opened = openMade(campaign.id, documentId, written, { characters: [...party.data, ...npcs.data], factions: factions.data, regions: regions.data });
    if ("error" in opened) return setError(opened.error);
    setError(null);
    goTo(opened.place);
  };

  const left = made ? leftOut(made.rewrite, made.used.holes.length).map((at) => made.used.holes[at] + 1) : [];
  const isSame = made && JSON.stringify(made.used) === JSON.stringify(picked);
  const chosen = listed(picked);
  const note = made
    ? [
        created ? `Saved as ${created.title}.` : written ? "The fixes are worked in. Look them over, then save." : "Your adventure is ready. Look it over, then create it.",
        left.length > 0 && `Not worked in: the ${left.length === 1 ? "fix" : "fixes"} for plot hole ${left.join(" and ")}.`,
      ]
        .filter(Boolean)
        .join(" ")
    : written
      ? chosen
        ? `${chosen} picked. Quillbert shows each change before and after.`
        : "Tick the fixes you want worked in."
      : `${chosen ? `${chosen} picked.` : "Quillbert sets the file down as an adventure you can edit."} Your file stays as it is.`;
  const problem = error ?? (making?.status === "failed" ? `It didn’t finish. ${making.error}` : null);
  const label = written ? "Work the fixes in" : "Make it an adventure";

  return (
    <div className={styles.bar} role="group" aria-label={label}>
      <span className={styles.barNote} role="status">
        {note}
      </span>
      {problem && (
        <span className={styles.error} role="alert">
          {problem}
        </span>
      )}
      {!isSame && (
        <button type="button" className={made ? styles.secondary : styles.primary} disabled={written !== null && !chosen} onClick={make}>
          {made ? "Make it again" : label}
        </button>
      )}
      {made &&
        (created ? (
          <PlaceLink className={styles.primary} to={`adventures/${created.id}`}>
            Open {created.title}
          </PlaceLink>
        ) : (
          <button type="button" className={styles.primary} onClick={open}>
            {written ? "See the changes" : "Open the draft"}
          </button>
        ))}
    </div>
  );
}
