import { useQueryClient } from "@tanstack/react-query";
import { useMemo, useState, type ComponentType } from "react";
import { signOut, useAuthStore } from "../domains/auth";
import type { Campaign } from "../domains/campaign";
import { clearDraft, showCharacter } from "../domains/cast";
import { CampaignPicker } from "../screens/campaigns/CampaignPicker";
import { MyLibrary } from "../screens/library/MyLibrary";
import { Login } from "../screens/login/Login";
import { Documents, type DocumentFocus } from "../screens/workspace/Documents";
import { Factions } from "../screens/workspace/Factions";
import { Maps } from "../screens/workspace/Maps";
import { Npcs } from "../screens/workspace/Npcs";
import { Players } from "../screens/workspace/Players";
import { AmbientCanvas } from "./ambient";
import { assistantTools } from "./assistantTools";
import { DraftReply } from "./DraftReply";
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
  // The document a citation chip asked to see; `at` re-triggers the highlight on a repeat click.
  const [focus, setFocus] = useState<DocumentFocus | null>(null);
  const queryClient = useQueryClient();
  // Stable per campaign, so a reply in flight keeps the same runner.
  const campaignId = campaign?.id ?? null;
  const runTool = useMemo(() => assistantTools(campaignId), [campaignId]);
  if (!ready) return null;
  // A reset link signs the user in; keep them on the form until they pick a new password.
  if (!session || recovering) return <Login />;

  const leave = () => {
    clearDraft();
    setCampaign(null);
    setLibrary(false);
    // Some query keys (the GM's library) carry no user id; the next GM must not see them.
    queryClient.clear();
    void signOut();
  };
  if (library) return <MyLibrary onBack={() => setLibrary(false)} />;
  if (!campaign) {
    return (
      <CampaignPicker email={session.user.email} onOpen={setCampaign} onOpenLibrary={() => setLibrary(true)} onSignOut={leave} />
    );
  }

  const View = VIEWS[view] ?? Documents;
  return (
    <WorkspaceShell
      campaign={campaign}
      activeView={view}
      onNavigate={(id) => VIEWS[id] && setView(id)}
      onSwitchCampaign={() => {
        // A draft belongs to the campaign it was made in.
        clearDraft();
        setCampaign(null);
      }}
      onSignOut={leave}
      onOpenSource={(documentId) => {
        setView("documents");
        setFocus({ documentId, at: Date.now() });
      }}
      onAddDocuments={() => {
        setView("documents");
        setFocus({ at: Date.now() });
      }}
      onTool={runTool}
      replyExtra={(message, leave) => (
        <DraftReply
          campaign={campaign}
          messageId={message.id}
          onShowList={(isPlayer) => {
            leave();
            setView(isPlayer ? "players" : "npcs");
          }}
          onOpen={(id, isPlayer) => {
            if (!showCharacter(id, isPlayer)) return;
            leave();
            setView(isPlayer ? "players" : "npcs");
          }}
        />
      )}
    >
      <View campaign={campaign} focus={focus} />
    </WorkspaceShell>
  );
}
