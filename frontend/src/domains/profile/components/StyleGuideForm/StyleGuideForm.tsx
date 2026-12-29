import { useState, type FormEvent } from "react";
import { ApiError } from "../../../../lib/api";
import { useUnsavedForm } from "../../../../lib/screenView";
import { Card, SectionTitle } from "../../../../ui/components";
import form from "../../../../ui/form/form.module.css";
import { STYLE_GUIDE_MAX, updateProfile, useProfile, useSetProfile, type Profile } from "../../api/profile";
import styles from "./StyleGuideForm.module.css";

const failure = (error: unknown) => (error instanceof ApiError ? error.message : "Check your connection and try again.");

/** Settings → Assistant: the style guide Quillbert follows in every campaign (#192, ADR-0026). */
export function StyleGuideForm() {
  const profile = useProfile();
  if (profile.isError) {
    return (
      <p role="alert" className={form.error}>
        Your style guide couldn't load. {failure(profile.error)}
      </p>
    );
  }
  if (!profile.data) return null;
  // Keyed on the saved text, so a save and Discard both reset the draft.
  return <Editor key={profile.data.styleGuide ?? ""} profile={profile.data} />;
}

function Editor({ profile }: { profile: Profile }) {
  const setProfile = useSetProfile();
  const saved = profile.styleGuide ?? "";
  const [text, setText] = useState(saved);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dirty = text.trim() !== saved;
  useUnsavedForm(dirty);

  const save = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      setProfile(await updateProfile({ styleGuide: text.trim() || null }));
    } catch (caught) {
      setError(failure(caught));
      setSaving(false);
    }
  };

  return (
    <Card>
      <form className={form.card} onSubmit={save}>
        <SectionTitle>How I write</SectionTitle>
        <p className={form.hint}>
          Your house style: tone, length, names, what to avoid. Quillbert follows it whenever it drafts for you, in every campaign. It never
          becomes a source or a cited fact.
        </p>
        <textarea
          aria-label="Style guide"
          className={styles.text}
          rows={10}
          maxLength={STYLE_GUIDE_MAX}
          value={text}
          placeholder={"Gritty low fantasy. Short, concrete sentences.\nNPCs speak plainly and rarely explain themselves."}
          onChange={(event) => setText(event.target.value)}
        />
        <div className={styles.meta}>
          <span className={styles.count} aria-live="polite">
            {text.length.toLocaleString("en-US")} / {STYLE_GUIDE_MAX.toLocaleString("en-US")}
          </span>
        </div>
        {error && (
          <p role="alert" className={form.error}>
            {error}
          </p>
        )}
        <div className={form.actions}>
          <button type="button" className={form.ghost} disabled={!dirty || saving} onClick={() => setText(saved)}>
            Discard
          </button>
          <button type="submit" className={form.primary} disabled={!dirty || saving}>
            {saving ? "Saving…" : "Save"}
          </button>
        </div>
      </form>
    </Card>
  );
}
