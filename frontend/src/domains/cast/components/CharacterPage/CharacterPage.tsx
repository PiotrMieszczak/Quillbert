import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type ReactNode } from "react";
import {
  charactersKey,
  deleteCharacter,
  saveCharacter,
  uploadPortrait,
  useCharacter,
  usePortrait,
} from "../../api/characters";
import { useSheet } from "../../api/sheets";
import type { AssistantDraft } from "../../model/assistantDraft";
import { emptyDraft, PORTRAIT_MAX_BYTES, PORTRAIT_TYPES, type CharacterDraft, type Sheet } from "../../model/types";
import { PortraitGenerator } from "../PortraitGenerator";
import { errorMessage, Fields, NumberRow, Panel, Prose, RecordMessage, RecordPage, Row, Secret } from "../RecordPage";
import { DraftFields } from "../DraftCard";
import { dndModifier, StatBlock } from "../StatBlock";
import styles from "./CharacterPage.module.css";

type CharacterPageProps = {
  /** Beside a saved record: how it is connected to others (ADR-0048). */
  connections?: ReactNode;
  campaignId: string;
  /** The campaign's system; undefined while the systems list loads. */
  systemId: string | undefined;
  systemName: string;
  /** null creates a new character of the kind `isPlayer` says. */
  characterId: string | null;
  isPlayer: boolean;
  /** The list this page was opened from, for the back link. */
  listLabel: string;
  onClose: () => void;
  /** A new character was saved; the page stays open on it if a portrait upload failed. */
  onCreated?: (id: string) => void;
  /** A new NPC Quillbert filled in (ADR-0037): it opens unsaved, with each field's source. */
  assistantDraft?: AssistantDraft;
  /** Open with the portrait shown full size: the chat asked to see it. */
  showPortrait?: boolean;
  /** A saved NPC's talks (ADR-0051): the Talk button and the Talks tab, given who they are. */
  talk?: { button: (who: Speaker) => ReactNode; tab: (who: Speaker) => ReactNode };
  /** Text a talk asked to keep: added to the GM notes, unsaved, once the record loads. */
  keepNote?: string;
};

/** Who a talk is with, as the page knows them. */
export type Speaker = { id: string; name: string; portrait: string | null };

const DETAILS: ["location" | "disposition" | "lastSeen", string][] = [
  ["location", "Location"],
  ["disposition", "Disposition"],
  ["lastSeen", "Last seen"],
];

const PROFILE: [keyof CharacterDraft["profile"], string][] = [
  ["playerName", "Player"],
  ["class", "Class"],
  ["race", "Race"],
  ["background", "Background"],
  ["xp", "XP"],
  ["pronouns", "Pronouns"],
];

/** One character: who they are, then tabs for the sheet, their story and the GM's notes
 *  (docs/design/overview.md §4 → Detail views). The sheet follows the campaign system's
 *  (ADR-0030). */
export function CharacterPage(props: CharacterPageProps) {
  const { campaignId, systemId, systemName, characterId, isPlayer, listLabel, onClose, onCreated, assistantDraft, showPortrait, connections, talk, keepNote } = props;
  // Set once a new character exists, so a failed portrait upload can be retried without creating it twice.
  const [createdId, setCreatedId] = useState<string | null>(null);
  const id = characterId ?? createdId;
  const isNew = id === null;
  const queryClient = useQueryClient();
  const character = useCharacter(campaignId, id);
  const sheet = useSheet(systemId);
  // What was typed since the last save; null means the page shows what is saved.
  const [draft, setDraft] = useState<CharacterDraft | null>(
    isNew ? (assistantDraft?.draft ?? emptyDraft(isPlayer)) : null,
  );
  // What a new page opened with, so an untouched one is not unsaved work.
  const [opened] = useState(draft);
  // Tags are typed as one comma-separated line and split on save.
  const [tags, setTags] = useState<string | null>(null);
  // A picked portrait waits for Save like every other change; `preview` is its blob URL.
  // `generated`: a kept AI draft, saved with the AI-generated mark (ADR-0036).
  const [picked, setPicked] = useState<{ file: File; preview: string; generated?: boolean } | null>(null);
  const portrait = usePortrait(character.data?.portraitUrl ?? null).data ?? null;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => () => void (picked && URL.revokeObjectURL(picked.preview)), [picked]);

  // Keep in notes (ADR-0051): the kept line joins the GM notes as an unsaved change, once the
  // record has loaded. Set during render, so the page never shows the notes without it.
  const [kept, setKept] = useState(false);
  if (keepNote && !kept && character.data && draft === null) {
    setKept(true);
    const notes = character.data.notes.trim();
    setDraft({ ...character.data, notes: notes ? `${notes}\n\n${keepNote}` : keepNote });
  }

  const shown = draft ?? character.data;
  if (!shown)
    return <RecordMessage listLabel={listLabel} onClose={onClose} error={character.error && errorMessage(character.error)} />;

  const set = <K extends keyof CharacterDraft>(key: K, value: CharacterDraft[K]) => setDraft({ ...shown, [key]: value });
  const text = (key: "role" | "quote" | "voice" | "notes" | "bio" | "species" | "appearance" | (typeof DETAILS)[number][0]) => ({
    value: shown[key],
    onChange: (value: string) => set(key, value),
  });
  const profile = (key: keyof CharacterDraft["profile"]) => ({
    value: shown.profile[key],
    onChange: (value: string) => set("profile", { ...shown.profile, [key]: value }),
  });
  const kind = shown.isPlayer ? "player character" : "NPC";
  // Only a saved NPC can be talked with; a player character is the table's own.
  const who: Speaker | null = !isNew && !shown.isPlayer && character.data ? { id: id!, name: character.data.name, portrait } : null;

  const pickPortrait = (file: File) => {
    if (!PORTRAIT_TYPES.includes(file.type)) return setError("The portrait must be a PNG, JPG or WebP image.");
    if (file.size > PORTRAIT_MAX_BYTES) return setError("The portrait must be 10 MB or smaller.");
    setError(null);
    setPicked({ file, preview: URL.createObjectURL(file) });
  };

  const keepGenerated = (file: File) => {
    setError(null);
    setPicked({ file, preview: URL.createObjectURL(file), generated: true });
  };

  const discard = () => {
    setDraft(null);
    setTags(null);
    setPicked(null);
    setError(null);
  };

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const body = { ...shown, tags: tags === null ? shown.tags : tags.split(",").map((tag) => tag.trim()).filter(Boolean) };
      // A change of portrait alone needs no write of the fields.
      let saved = isNew || draft || tags !== null ? await saveCharacter(campaignId, id, body, shown.stats === character.data?.stats) : character.data!;
      if (isNew) onCreated?.(saved.id);
      if (picked) {
        try {
          saved = await uploadPortrait(campaignId, saved.id, picked.file, picked.generated);
        } catch (failure) {
          // The fields are saved; say so, and let Save retry just the portrait on a saved character.
          await queryClient.invalidateQueries({ queryKey: charactersKey(campaignId) });
          queryClient.setQueryData([...charactersKey(campaignId), "one", saved.id], saved);
          setCreatedId(saved.id);
          setDraft(null);
          setTags(null);
          setError(`${isNew ? "The character was created" : "Your changes were saved"}, but the portrait did not upload. ${errorMessage(failure)}`);
          return;
        }
      }
      await queryClient.invalidateQueries({ queryKey: charactersKey(campaignId) });
      if (isNew) return onClose();
      queryClient.setQueryData([...charactersKey(campaignId), "one", id], saved);
      discard();
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    setBusy(true);
    try {
      await deleteCharacter(campaignId, id!);
      await queryClient.invalidateQueries({ queryKey: charactersKey(campaignId) });
      onClose();
    } catch (failure) {
      setError(errorMessage(failure));
      setBusy(false);
    }
  };

  return (
    <RecordPage
      listLabel={listLabel}
      name={shown.name}
      onName={(value) => set("name", value)}
      namePlaceholder={`Name this ${kind}`}
      subtitle={shown.role}
      onSubtitle={(value) => set("role", value)}
      subtitlePlaceholder="Role, e.g. Human Cleric"
      relationship={shown.relationship}
      onRelationship={(value) => set("relationship", value)}
      portrait={{
        src: picked?.preview ?? portrait,
        accept: PORTRAIT_TYPES,
        onPick: pickPortrait,
        generated: picked ? Boolean(picked.generated) : Boolean(character.data?.portraitGenerated),
        startOpen: showPortrait,
      }}
      isNew={isNew}
      dirty={draft !== null || tags !== null || picked !== null}
      unsaved={tags !== null || picked !== null || (draft !== null && (!isNew || JSON.stringify(draft) !== JSON.stringify(opened)))}
      busy={busy}
      canSave={shown.name.trim() !== ""}
      saveLabel={isNew ? `Create ${kind}` : "Save changes"}
      error={error}
      onClose={onClose}
      onSave={() => void save()}
      onDiscard={discard}
      onRemove={() => void remove()}
      tabs={[
        ...(assistantDraft && isNew
          ? [
              {
                key: "drafted",
                label: "From Quillbert",
                content: <DraftSources drafted={assistantDraft} sheet={sheet.data} />,
              },
            ]
          : []),
        {
          key: "sheet",
          label: "Sheet",
          content: sheet.data ? (
            <StatBlock
              sheet={sheet.data}
              stats={shown.stats}
              onChange={(stats) => set("stats", stats)}
              hideEmpty={!isNew}
              modifier={systemId?.startsWith("dnd-") ? dndModifier : undefined}
            />
          ) : (
            <Panel title="Sheet">
              <p className={styles.note}>
                {sheet.isError
                  ? `Could not load the ${systemName} sheet. ${errorMessage(sheet.error)}`
                  : sheet.data === null
                    ? `No character sheet is saved for ${systemName} yet, so there is no stat block.`
                    : "Loading the sheet…"}
              </p>
            </Panel>
          ),
        },
        {
          key: "story",
          label: "Story",
          content: (
            <>
              <Panel title="Story">
                <Prose label="Bio" {...text("bio")} maxLength={20000} placeholder="Where they come from and what they want" />
                <Prose label="Quote" {...text("quote")} placeholder="A line that sounds like them" />
                <Prose label="Voice" {...text("voice")} maxLength={600} placeholder="How they speak and move: pace, words they use, tics, gestures" />
              </Panel>
              <Panel title="Look">
                <Fields>
                  <Row label="Species" {...text("species")} placeholder="e.g. Aslan" />
                </Fields>
                <Prose label="Appearance" {...text("appearance")} maxLength={2000} placeholder="What they look like: body, face, clothes, gear" />
              </Panel>
              {!isNew && <PortraitGenerator campaignId={campaignId} characterId={id!} onUse={keepGenerated} />}
              <Panel title="In the campaign">
                <Fields>
                  {DETAILS.map(([key, label]) => (
                    <Row key={key} label={label} {...text(key)} />
                  ))}
                  <NumberRow label="Level" value={shown.level} onChange={(value) => set("level", value)} min={0} max={99} />
                  <Row label="Tags" value={tags ?? shown.tags.join(", ")} onChange={setTags} maxLength={800} placeholder="Comma-separated" />
                </Fields>
              </Panel>
            </>
          ),
        },
        ...(shown.isPlayer
          ? [
              {
                key: "player",
                label: "Player",
                content: (
                  <Panel title="Player">
                    <Fields>
                      {PROFILE.map(([key, label]) => (
                        <Row key={key} label={label} {...profile(key)} />
                      ))}
                    </Fields>
                    <Prose label="Bonds" {...profile("bonds")} />
                  </Panel>
                ),
              },
            ]
          : []),
        ...(talk && who ? [{ key: "talks", label: "Talks", content: talk.tab(who) }] : []),
      ]}
      heroAction={talk && who ? talk.button(who) : undefined}
      pills={[[shown.species, shown.profile.class].filter((part) => part.trim()).join(" · "), shown.location]}
      aside={
        <>
          <Secret {...text("notes")} />
          {!isNew && connections}
        </>
      }
    />
  );
}

/** Where each field Quillbert filled came from, or that it is Quillbert's own idea (AC-014). */
function DraftSources({ drafted, sheet }: { drafted: AssistantDraft; sheet: Sheet | null | undefined }) {
  return (
    <Panel title="From Quillbert" note="Not saved yet">
      <p className={styles.note}>What Quillbert proposed and where each part came from. Check it, edit what is wrong, then create it.</p>
      <DraftFields drafted={drafted} sheet={sheet} />
    </Panel>
  );
}
