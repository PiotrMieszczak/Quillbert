import { useEffect } from "react";
import { Navigate, Outlet, useLocation, useParams } from "react-router";
import { forgetReturnPath, returnPath, useAuthStore } from "../domains/auth";
import { useTitle } from "../lib/title";
import { backTo, type BackTo } from "../screens/backTo";
import { CampaignPicker } from "../screens/campaigns/CampaignPicker";
import { MyLibrary } from "../screens/library/MyLibrary";
import { Login } from "../screens/login/Login";
import { Message } from "../screens/message/Message";
import { Settings } from "../screens/settings/Settings";
import { SETTINGS_TABS, settingsTab, type SettingsTab } from "../screens/settings/tabs";
// Off for now (#227): the moving background distracted. Restore this import and the
// <AmbientCanvas /> below to bring the scene back; app/ambient/ is kept unchanged.
// import { AmbientCanvas } from "./ambient";
import { useLeaveGuard } from "./leaving";
import { useSignOut } from "./useSignOut";

export function Root() {
  const { ready, session, recovering } = useAuthStore();
  useLeaveGuard();
  // Until supabase-js has read the address, nothing may change it: a sign-in comes back in its hash.
  if (!ready) return null;
  // A reset link signs the user in; keep them on the form until they pick a new password. The
  // address stays, so signing in opens the page they asked for.
  if (!session || recovering) return <SignIn />;
  return (
    <>
      {/* <AmbientCanvas /> — off for now (#227) */}
      <Outlet />
    </>
  );
}

function SignIn() {
  useTitle("Sign in");
  return <Login />;
}

/** The start address: on to the page Google sign-in interrupted, a Settings tab from an old
 *  `/#connections` link, or the campaigns. */
export function Home() {
  const { hash } = useLocation();
  useEffect(forgetReturnPath, []);
  const back = returnPath();
  const tab = settingsTab(hash.slice(1));
  return <Navigate to={back && back !== "/" ? back : tab ? `/settings/${tab}` : "/campaigns"} replace />;
}

export function Campaigns() {
  const email = useAuthStore((state) => state.session?.user.email);
  const signOut = useSignOut();
  useTitle("Campaigns");
  return <CampaignPicker email={email} onSignOut={signOut} />;
}

export function Library() {
  const { state } = useLocation();
  useTitle("My library");
  return <MyLibrary back={backTo(state)} />;
}

export function SettingsRoute() {
  const { state } = useLocation();
  const { tab } = useParams();
  const known = settingsTab(tab);
  if (tab === undefined) return <Navigate to="/settings/profile" replace state={state} />;
  return known ? <SettingsPage tab={known} back={backTo(state)} /> : <NotFound />;
}

function SettingsPage({ tab, back }: { tab: SettingsTab; back: BackTo }) {
  useTitle(`${SETTINGS_TABS.find((item) => item.id === tab)?.label} · Settings`);
  return <Settings tab={tab} back={back} />;
}

export function NotFound() {
  return <Message title="Page not found" text="Nothing lives at this address." />;
}
