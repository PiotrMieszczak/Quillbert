import { supabase } from "../../lib/supabase";

const redirectTo = () => window.location.origin;

const RETURN_KEY = "qb-return-to";

/** Google sends the GM back to the start address, so the page they were on is kept in this tab. */
const rememberPath = () => sessionStorage.setItem(RETURN_KEY, window.location.pathname + window.location.search);

/** The page to go on to after Google, or null. */
export const returnPath = () => sessionStorage.getItem(RETURN_KEY);
export const forgetReturnPath = () => sessionStorage.removeItem(RETURN_KEY);

/** Each throws the Supabase error message on failure. */
async function check({ error }: { error: { message: string } | null }) {
  if (error) throw new Error(error.message);
}

export const signIn = (email: string, password: string) =>
  supabase.auth.signInWithPassword({ email, password }).then(check);

/** Resolves true when a session was created, false when email confirmation is pending. */
export const signUp = async (email: string, password: string) => {
  const result = await supabase.auth.signUp({ email, password, options: { emailRedirectTo: redirectTo() } });
  await check(result);
  return result.data.session !== null;
};

export const resendConfirmation = (email: string) =>
  supabase.auth.resend({ type: "signup", email, options: { emailRedirectTo: redirectTo() } }).then(check);

export const signInWithGoogle = () => {
  rememberPath();
  return supabase.auth.signInWithOAuth({ provider: "google", options: { redirectTo: redirectTo() } }).then(check);
};

export const requestPasswordReset = (email: string) =>
  supabase.auth.resetPasswordForEmail(email, { redirectTo: redirectTo() }).then(check);

export const setNewPassword = (password: string) => supabase.auth.updateUser({ password }).then(check);

export const signOut = () => supabase.auth.signOut().then(check);

// Settings → Sign-in and security (#191). Credentials live in Supabase Auth (ADR-0020).

/** Sends a confirmation link to the old and the new address (Secure email change);
 *  the address changes once both are confirmed. */
export const changeEmail = (email: string) =>
  supabase.auth.updateUser({ email }, { emailRedirectTo: redirectTo() }).then(check);

/** Checks the current password by signing in with it, then sets the new one. The fresh
 *  sign-in also satisfies Secure password change, which wants a recent session. */
export async function changePassword(email: string, current: string, next: string) {
  const verified = await supabase.auth.signInWithPassword({ email, password: current });
  if (verified.error) throw new Error("Your current password isn't right.");
  await supabase.auth.updateUser({ password: next }).then(check);
}

/** Sends the GM to Google; they come back signed in with Google linked. Needs Manual
 *  linking on in Supabase Auth (docs/setup-guide.md). */
export const connectGoogle = () => {
  rememberPath();
  return supabase.auth.linkIdentity({ provider: "google", options: { redirectTo: redirectTo() } }).then(check);
};

export async function disconnectGoogle() {
  const { data, error } = await supabase.auth.getUserIdentities();
  if (error) throw new Error(error.message);
  const google = data.identities.find((identity) => identity.provider === "google");
  if (!google) return;
  await supabase.auth.unlinkIdentity(google).then(check);
  // The session's user still lists Google until it is refreshed.
  await supabase.auth.refreshSession().then(check);
}

/** Ends every other session of this account; this one stays signed in. */
export const signOutOthers = () => supabase.auth.signOut({ scope: "others" }).then(check);
