import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type ComponentType } from "react";
import { signOut, useAuthStore } from "../domains/auth";
import type { Campaign } from "../domains/campaign";
import { CampaignPicker } from "../screens/campaigns/CampaignPicker";
import { MyLibrary } from "../screens/library/MyLibrary";
import { Login } from "../screens/login/Login";
import { Settings } from "../screens/settings/Settings";
import { tabFromHash } from "../screens/settings/tabs";
import { Documents, type DocumentFocus } from "../screens/workspace/Documents";
import { Factions } from "../screens/workspace/Factions";
import { Maps } from "../screens/workspace/Maps";
import { Npcs } from "../screens/workspace/Npcs";
import { Players } from "../screens/workspace/Players";
import { AmbientCanvas } from "./ambient";
import { WorkspaceShell } from "./shell";

// shortcut: view and campaign live in state, not the URL; React Router replaces this in #7.
// Overview is unlisted while it shows fixture data; see navItems `built`.
const VIEWS: Record<string, ComponentType<{ campaign: Campaign; focus: DocumentFocus | null }>> = {
  npcs: Npcs,
  players: Players,
  factions: Factions,
  maps: Maps,
  documents: Documents,
};

export function App() {
  return (
    <>
      <AmbientCanvas />
      <Screen />
    </>
  );
}

function Screen() {
  const { ready, session, recovering } = useAuthStore();
  const [view, setView] = useState("documents");
  const [campaign, setCampaign] = useState<Campaign | null>(null);
  const [library, setLibrary] = useState(false);
  // A link such as `/#connections` opens Settings on that tab.
  const [settings, setSettings] = useState(() => tabFromHash(window.location.hash) !== null);
  // The document a citation chip asked to see; `at` re-triggers the highlight on a repeat click.
  const [focus, setFocus] = useState<DocumentFocus | null>(null);
  const queryClient = useQueryClient();
  useEffect(() => {
    const onHash = () => {
      // Back from `/#connections` leaves no tab in the hash: close Settings with it.
      setSettings(tabFromHash(window.location.hash) !== null);
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  if (!ready) return null;
  // A reset link signs the user in; keep them on the form until they pick a new password.
  if (!session || recovering) return <Login />;

  const leave = () => {
    setCampaign(null);
    setLibrary(false);
    setSettings(false);
    // Some query keys (the GM's library) carry no user id; the next GM must not see them.
    queryClient.clear();
    void signOut();
  };
  const openSettings = () => setSettings(true);
  if (settings) {
    const closeSettings = () => {
      window.history.replaceState(null, "", window.location.pathname + window.location.search);
      setSettings(false);
    };
    return <Settings backLabel={campaign ? campaign.name : "Campaigns"} onBack={closeSettings} />;
  }
  if (library) return <MyLibrary onBack={() => setLibrary(false)} />;
  if (!campaign) {
    return (
      <CampaignPicker email={session.user.email} onOpen={setCampaign} onOpenLibrary={() => setLibrary(true)} onOpenSettings={openSettings} onSignOut={leave} />
    );
  }

  const View = VIEWS[view] ?? Documents;
  return (
    <WorkspaceShell
      campaign={campaign}
      activeView={view}
      onNavigate={(id) => VIEWS[id] && setView(id)}
      email={session.user.email}
      onSwitchCampaign={() => setCampaign(null)}
      onOpenSettings={openSettings}
      onSignOut={leave}
      onOpenSource={(documentId) => {
        setView("documents");
        setFocus({ documentId, at: Date.now() });
      }}
      onAddDocuments={() => {
        setView("documents");
        setFocus({ at: Date.now() });
      }}
    >
      <View campaign={campaign} focus={focus} />
    </WorkspaceShell>
  );
}
