import { useState, type ChangeEvent, type FormEvent } from "react";
import { ApiError } from "../../../../lib/api";
import { useUnsavedForm } from "../../../../lib/screenView";
import { Card, SectionTitle } from "../../../../ui/components";
import form from "../../../../ui/form/form.module.css";
import {
  AVATAR_MAX_BYTES,
  removeAvatar,
  updateProfile,
  uploadAvatar,
  useAvatarImage,
  useProfile,
  useSetProfile,
  type Profile,
} from "../../api/profile";
import styles from "./ProfileForm.module.css";

const failure = (error: unknown) => (error instanceof ApiError ? error.message : "Check your connection and try again.");

/** Settings → Profile: the avatar, the display name and the table name (#190). */
export function ProfileForm() {
  const profile = useProfile();
  if (profile.isError) return <p role="alert" className={form.error}>Your profile couldn't load. {failure(profile.error)}</p>;
  if (!profile.data) return null;
  // Keyed on the saved values, so Discard and a save both reset the draft.
  const { displayName, tableName } = profile.data;
  return (
    <div className={styles.stack}>
      <AvatarCard profile={profile.data} />
      <NamesCard key={`${displayName}\u0000${tableName ?? ""}`} profile={profile.data} />
    </div>
  );
}

function AvatarCard({ profile }: { profile: Profile }) {
  const setProfile = useSetProfile();
  const image = useAvatarImage(profile.avatarUrl).data;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const initial = profile.displayName.trim().charAt(0).toUpperCase() || "?";

  const run = async (write: () => Promise<Profile>) => {
    setBusy(true);
    setError(null);
    try {
      setProfile(await write());
    } catch (caught) {
      setError(failure(caught));
    } finally {
      setBusy(false);
    }
  };

  const pick = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (file.size > AVATAR_MAX_BYTES) {
      setError("That image is over 2 MB. Pick a smaller one.");
      return;
    }
    void run(() => uploadAvatar(file));
  };

  return (
    <Card className={styles.avatarCard}>
      <div className={styles.tile} aria-hidden>
        {image ? <img src={image} alt="" /> : initial}
      </div>
      <div className={styles.avatarBody}>
        <SectionTitle>Avatar</SectionTitle>
        <p className={form.hint}>Square images work best. PNG, JPG or WebP, up to 2 MB. Until you add one, your initial is shown.</p>
        <div className={form.row}>
          <label className={[form.secondary, busy && form.disabled].filter(Boolean).join(" ")}>
            <input type="file" accept="image/png,image/jpeg,image/webp" onChange={pick} disabled={busy} className={form.file} />
            {busy ? "Saving…" : "Upload image"}
          </label>
          <button type="button" className={form.ghost} disabled={busy || !profile.avatarUrl} onClick={() => void run(removeAvatar)}>
            Remove
          </button>
        </div>
        {error && (
          <p role="alert" className={form.error}>
            {error}
          </p>
        )}
      </div>
    </Card>
  );
}

function NamesCard({ profile }: { profile: Profile }) {
  const setProfile = useSetProfile();
  const [displayName, setDisplayName] = useState(profile.displayName);
  const [tableName, setTableName] = useState(profile.tableName ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dirty = displayName.trim() !== profile.displayName || tableName.trim() !== (profile.tableName ?? "");
  useUnsavedForm(dirty);
  const valid = displayName.trim().length > 0;

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!dirty || !valid) return;
    setSaving(true);
    setError(null);
    try {
      setProfile(await updateProfile({ displayName: displayName.trim(), tableName: tableName.trim() || null }));
    } catch (caught) {
      setError(failure(caught));
      setSaving(false);
    }
  };

  const discard = () => {
    setDisplayName(profile.displayName);
    setTableName(profile.tableName ?? "");
    setError(null);
  };

  return (
    <Card>
      <form className={form.card} onSubmit={save}>
        <SectionTitle>Profile</SectionTitle>
        <div className={form.fields}>
          <label className={form.field}>
            <span className={form.label}>Display name</span>
            <input className={form.input} value={displayName} maxLength={60} required onChange={(e) => setDisplayName(e.target.value)} />
          </label>
          <label className={form.field}>
            <span className={form.label}>
              Table or group <span className={form.optional}>(optional)</span>
            </span>
            <input className={form.input} value={tableName} maxLength={80} onChange={(e) => setTableName(e.target.value)} />
          </label>
        </div>
        {error && (
          <p role="alert" className={form.error}>
            {error}
          </p>
        )}
        <div className={form.actions}>
          <button type="button" className={form.ghost} disabled={!dirty || saving} onClick={discard}>
            Discard
          </button>
          <button type="submit" className={form.primary} disabled={!dirty || !valid || saving}>
            {saving ? "Saving…" : "Save changes"}
          </button>
        </div>
      </form>
    </Card>
  );
}
