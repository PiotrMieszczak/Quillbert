import { useState, type FormEvent, type ReactNode } from "react";
import { Card, SectionTitle } from "../../../../ui/components";
import form from "../../../../ui/form/form.module.css";
import { changeEmail, changePassword, connectGoogle, disconnectGoogle, requestPasswordReset, setNewPassword, signOutOthers } from "../../api";
import { useAuthStore } from "../../store";
import styles from "./SecuritySettings.module.css";

const MIN_PASSWORD = 8;
const message = (error: unknown) => (error instanceof Error ? error.message : "Check your connection and try again.");

/** A button's async action with its own busy, error and done state. */
function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const run = async (action: () => Promise<unknown>, success: string) => {
    setBusy(true);
    setError(null);
    setDone(null);
    try {
      await action();
      setDone(success);
      return true;
    } catch (caught) {
      setError(message(caught));
      return false;
    } finally {
      setBusy(false);
    }
  };
  const status: ReactNode = error ? (
    <p role="alert" className={form.error}>
      {error}
    </p>
  ) : done ? (
    <p role="status" className={form.ok}>
      {done}
    </p>
  ) : null;
  return { busy, run, status, fail: setError };
}

/** Settings → Sign-in and security (#191). Everything here is Supabase Auth (ADR-0020). */
export function SecuritySettings() {
  const user = useAuthStore((state) => state.session?.user);
  if (!user) return null;
  const providers = new Set((user.identities ?? []).map((identity) => identity.provider));
  const email = user.email ?? "";
  // Supabase doesn't tell the client whether a Google account has a password; an email
  // identity means it does.
  const hasPassword = providers.has("email") || !providers.has("google");
  return (
    <div className={styles.stack}>
      <EmailCard email={email} pending={user.new_email ?? null} canChange={hasPassword} />
      {hasPassword ? <PasswordCard email={email} /> : <AddPasswordCard />}
      <MethodsCard google={providers.has("google")} password={hasPassword} />
      <DevicesCard />
    </div>
  );
}

function EmailCard({ email, pending, canChange }: { email: string; pending: string | null; canChange: boolean }) {
  const [open, setOpen] = useState(false);
  const [next, setNext] = useState("");
  const { busy, run, status } = useAction();

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const ok = await run(
      () => changeEmail(next.trim()),
      `Check both inboxes. Your email changes to ${next.trim()} once you confirm from ${email} and from the new address.`,
    );
    if (ok) setOpen(false);
  };

  return (
    <Card className={form.card}>
      <div className={styles.head}>
        <div>
          <SectionTitle>Email</SectionTitle>
          <p className={styles.value}>{email}</p>
        </div>
        {canChange && !open && (
          <button type="button" className={form.secondary} onClick={() => setOpen(true)}>
            Change email
          </button>
        )}
      </div>
      {!canChange && <p className={form.hint}>This address comes from your Google account. Change it in Google and it updates here the next time you sign in.</p>}
      {pending && <p className={form.hint}>Waiting for you to confirm {pending} from both inboxes.</p>}
      {open && (
        <form className={styles.inline} onSubmit={submit}>
          <label className={form.field}>
            <span className={form.label}>New email</span>
            <input className={form.input} type="email" required value={next} onChange={(e) => setNext(e.target.value)} placeholder="name@example.com" />
          </label>
          <div className={form.row}>
            <button type="submit" className={form.primary} disabled={busy || !next.trim()}>
              {busy ? "Sending…" : "Send confirmation"}
            </button>
            <button type="button" className={form.ghost} onClick={() => setOpen(false)}>
              Cancel
            </button>
          </div>
          <p className={form.hint}>We email a link to both addresses. Nothing changes until you confirm from each.</p>
        </form>
      )}
      {status}
    </Card>
  );
}

function PasswordCard({ email }: { email: string }) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [repeat, setRepeat] = useState("");
  const { busy, run, status, fail } = useAction();
  const reset = useAction();

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (next.length < MIN_PASSWORD) return fail(`Your new password needs at least ${MIN_PASSWORD} characters.`);
    if (next !== repeat) return fail("The new passwords don't match.");
    const ok = await run(() => changePassword(email, current, next), "Password updated.");
    if (ok) {
      setCurrent("");
      setNext("");
      setRepeat("");
    }
  };

  return (
    <Card>
      <form className={form.card} onSubmit={submit}>
        <SectionTitle>Password</SectionTitle>
        <label className={[form.field, styles.narrow].join(" ")}>
          <span className={form.label}>Current password</span>
          <input className={form.input} type="password" autoComplete="current-password" required value={current} onChange={(e) => setCurrent(e.target.value)} />
        </label>
        <div className={form.fields}>
          <label className={form.field}>
            <span className={form.label}>New password</span>
            <input className={form.input} type="password" autoComplete="new-password" required value={next} onChange={(e) => setNext(e.target.value)} />
          </label>
          <label className={form.field}>
            <span className={form.label}>Repeat new password</span>
            <input className={form.input} type="password" autoComplete="new-password" required value={repeat} onChange={(e) => setRepeat(e.target.value)} />
          </label>
        </div>
        <p className={form.hint}>At least {MIN_PASSWORD} characters.</p>
        {status}
        {reset.status}
        <div className={styles.split}>
          <button
            type="button"
            className={styles.link}
            disabled={reset.busy}
            onClick={() => void reset.run(() => requestPasswordReset(email), `We sent a reset link to ${email}.`)}
          >
            Forgot your password? Email me a reset link
          </button>
          <button type="submit" className={form.primary} disabled={busy || !current || !next || !repeat}>
            {busy ? "Updating…" : "Update password"}
          </button>
        </div>
      </form>
    </Card>
  );
}

function AddPasswordCard() {
  const [next, setNext] = useState("");
  const [repeat, setRepeat] = useState("");
  const { busy, run, status, fail } = useAction();

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (next.length < MIN_PASSWORD) return fail(`Your password needs at least ${MIN_PASSWORD} characters.`);
    if (next !== repeat) return fail("The passwords don't match.");
    const ok = await run(() => setNewPassword(next), "Password set. You can now also sign in with your email and this password.");
    if (ok) {
      setNext("");
      setRepeat("");
    }
  };

  return (
    <Card>
      <form className={form.card} onSubmit={submit}>
        <SectionTitle>Password</SectionTitle>
        <p className={form.hint}>You sign in with Google. Add a password to also sign in with your email, for example on a device without your Google account. If you added one before, this replaces it.</p>
        <div className={form.fields}>
          <label className={form.field}>
            <span className={form.label}>Password</span>
            <input className={form.input} type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} />
          </label>
          <label className={form.field}>
            <span className={form.label}>Repeat password</span>
            <input className={form.input} type="password" autoComplete="new-password" value={repeat} onChange={(e) => setRepeat(e.target.value)} />
          </label>
        </div>
        {status}
        <div className={form.actions}>
          <button type="submit" className={form.primary} disabled={busy || !next || !repeat}>
            {busy ? "Saving…" : "Add a password"}
          </button>
        </div>
      </form>
    </Card>
  );
}

function MethodsCard({ google, password }: { google: boolean; password: boolean }) {
  const { busy, run, status } = useAction();
  const onlyWay = google && !password;
  return (
    <Card className={form.card}>
      <SectionTitle>Ways you sign in</SectionTitle>
      <div className={styles.method}>
        <span className={styles.mark} aria-hidden>
          G
        </span>
        <span className={styles.methodName}>Google</span>
        <span className={google ? styles.on : styles.off}>{google ? "✓ Connected" : "Not connected"}</span>
        {google ? (
          <button
            type="button"
            className={form.ghost}
            disabled={busy || onlyWay}
            title={onlyWay ? "Add a password first, so you can still sign in" : undefined}
            onClick={() => void run(disconnectGoogle, "Google disconnected.")}
          >
            Disconnect
          </button>
        ) : (
          <button type="button" className={form.secondary} disabled={busy} onClick={() => void run(connectGoogle, "Opening Google…")}>
            Connect
          </button>
        )}
      </div>
      {onlyWay && <p className={form.hint}>Google is your only way to sign in, so it can't be disconnected. Add a password first.</p>}
      <div className={styles.method}>
        <span className={styles.mark} aria-hidden>
          @
        </span>
        <span className={styles.methodName}>Email and password</span>
        <span className={password ? styles.on : styles.off}>{password ? "✓ Set" : "Not set"}</span>
      </div>
      {status}
    </Card>
  );
}

function DevicesCard() {
  const { busy, run, status } = useAction();
  return (
    <Card className={form.card}>
      <div className={styles.head}>
        <div>
          <SectionTitle>Other devices</SectionTitle>
          <p className={form.hint}>Signed in somewhere you no longer use? This keeps you signed in here and ends every other session.</p>
        </div>
        <button type="button" className={form.secondary} disabled={busy} onClick={() => void run(signOutOthers, "Signed out everywhere else.")}>
          Sign out everywhere else
        </button>
      </div>
      {status}
    </Card>
  );
}
