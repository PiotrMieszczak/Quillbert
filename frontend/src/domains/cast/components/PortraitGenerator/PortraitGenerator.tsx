import { useEffect, useState } from "react";
import { generatePortrait, usePortraitPrompt } from "../../api/characters";
import { errorMessage, Panel } from "../RecordPage";
import styles from "./PortraitGenerator.module.css";

const STYLE_LABELS: Record<string, string> = { painterly: "Painterly", ink: "Ink", watercolour: "Watercolour" };

type PortraitGeneratorProps = {
  campaignId: string;
  characterId: string;
  /** Keep the draft: it becomes the picked portrait and is saved with the page's Save. */
  onUse: (file: File) => void;
};

/** Makes a portrait from a description (ADR-0036). A draft is only shown here; nothing is stored
 *  until the GM chooses "Use this portrait" and saves. */
export function PortraitGenerator({ campaignId, characterId, onUse }: PortraitGeneratorProps) {
  const prompt = usePortraitPrompt(campaignId, characterId);
  const [description, setDescription] = useState<string | null>(null);
  const [style, setStyle] = useState<string | null>(null);
  const [draft, setDraft] = useState<{ file: File; preview: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => () => void (draft && URL.revokeObjectURL(draft.preview)), [draft]);

  const text = description ?? prompt.data?.description ?? "";
  const chosen = style ?? prompt.data?.style ?? "painterly";

  const generate = async () => {
    setBusy(true);
    setError(null);
    try {
      const file = await generatePortrait(campaignId, characterId, text, chosen);
      setDraft({ file, preview: URL.createObjectURL(file) });
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Panel title="Physical description" note="AI portrait">
      <label className={styles.field}>
        <span className={styles.label}>What the portrait shows, physically only</span>
        <textarea
          className={styles.input}
          rows={3}
          value={text}
          maxLength={1000}
          placeholder={prompt.isLoading ? "Quillbert is describing their look…" : "Species, build, face, clothes, gear"}
          onChange={(event) => setDescription(event.target.value)}
        />
      </label>
      <div className={styles.controls}>
        <label className={styles.field}>
          <span className={styles.label}>Style</span>
          <select className={styles.input} value={chosen} onChange={(event) => setStyle(event.target.value)}>
            {(prompt.data?.styles ?? Object.keys(STYLE_LABELS)).map((key) => (
              <option key={key} value={key}>
                {STYLE_LABELS[key] ?? key}
              </option>
            ))}
          </select>
        </label>
        <button type="button" className={styles.primary} disabled={busy || text.trim() === ""} onClick={() => void generate()}>
          {busy ? "Generating…" : draft ? "Try again" : "Generate"}
        </button>
      </div>
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
      {draft && (
        <figure className={styles.draft}>
          <img src={draft.preview} alt="Generated portrait draft" />
          <figcaption className={styles.caption}>
            <span>Draft, made by an image model. Nothing is saved until you use it and save.</span>
            <button type="button" className={styles.ghost} onClick={() => onUse(draft.file)}>
              Use this portrait
            </button>
          </figcaption>
        </figure>
      )}
    </Panel>
  );
}
