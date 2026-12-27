import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState, type ComponentType } from "react";
import { signOut, useAuthStore } from "../domains/auth";
import type { Campaign } from "../domains/campaign";
import { clearDraft, showCharacter } from "../domains/cast";
import { setScreenContext } from "../domains/assistant";
import { crucibleView, resetCrucible } from "../domains/crucible";
import { clearQuestDrafts, showQuest } from "../domains/quests";
import { closeMap } from "../domains/maps";
import { clearRegionDrafts, showRegion } from "../domains/regions";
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
import { Quests } from "../screens/workspace/Quests";
import { Regions } from "../screens/workspace/Regions";
import { Crucible } from "../screens/workspace/Crucible";
// Off for now (#227): the moving background distracted. Restore this import and the
// <AmbientCanvas /> below to bring the scene back; app/ambient/ is kept unchanged.
// import { AmbientCanvas } from "./ambient";
import { assistantTools } from "./assistantTools";
import { DocumentToasts } from "./DocumentToasts";
import { DraftReply } from "./DraftReply";
import { WorkspaceShell } from "./shell";

// shortcut: view and campaign live in state, not the URL; React Router replaces this in #7.
// Overview is unlisted while it shows fixture data; see navItems `built`.
const VIEWS: Record<string, ComponentType<{ campaign: Campaign; focus: DocumentFocus | null; onNavigate: (view: string) => void }>> = {
  npcs: Npcs,
  players: Players,
  factions: Factions,
  quests: Quests,
  regions: Regions,
  maps: Maps,
  crucible: Crucible,
  documents: Documents,
};

// The open page's own description, sent with each turn; only Crucible has one (ADR-0040).
setScreenContext(crucibleView);

export function App() {
  return (
    <>
      {/* <AmbientCanvas /> — off for now (#227) */}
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
  // Stable per campaign, so a reply in flight keeps the same runner.
  const campaignId = campaign?.id ?? null;
  // A tool that changes a page shows it, so the GM sees what Quillbert did (ADR-0040).
  const runTool = useMemo(() => assistantTools(campaignId, setView), [campaignId]);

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
    clearDraft();
    clearQuestDrafts();
    clearRegionDrafts();
    resetCrucible();
    closeMap();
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
  const openDocument = (documentId: string) => {
    setView("documents");
    setFocus({ documentId, at: Date.now() });
  };
  return (
    <WorkspaceShell
      campaign={campaign}
      activeView={view}
      onNavigate={(id) => VIEWS[id] && setView(id)}
      email={session.user.email}
      onSwitchCampaign={() => {
        // A draft belongs to the campaign it was made in.
        clearDraft();
        clearQuestDrafts();
        clearRegionDrafts();
        closeMap();
        setCampaign(null);
      }}
      onOpenSettings={openSettings}
      onSignOut={leave}
      onOpenSource={openDocument}
      onAddDocuments={() => {
        setView("documents");
        setFocus({ at: Date.now() });
      }}
      onTool={runTool}
      replyExtra={(message, closePanel) => (
        <DraftReply
          campaign={campaign}
          messageId={message.id}
          onShowList={(isPlayer) => {
            closePanel();
            setView(isPlayer ? "players" : "npcs");
          }}
          onOpen={(id, isPlayer) => {
            if (!showCharacter(id, isPlayer)) return;
            closePanel();
            setView(isPlayer ? "players" : "npcs");
          }}
          onShowQuests={() => {
            closePanel();
            setView("quests");
          }}
          onOpenQuest={(id) => {
            if (!showQuest(id)) return;
            closePanel();
            setView("quests");
          }}
          onShowRegions={() => {
            closePanel();
            setView("regions");
          }}
          onOpenRegion={(id) => {
            if (!showRegion(id)) return;
            closePanel();
            setView("regions");
          }}
        />
      )}
    >
      <View campaign={campaign} focus={focus} onNavigate={setView} />
      <DocumentToasts
        key={campaign.id}
        campaignId={campaign.id}
        quiet={View === Documents}
        onView={(documentId) => {
          if (documentId) return openDocument(documentId);
          // The list alone: an old request must not flash a row or reopen the upload popup.
          setFocus(null);
          setView("documents");
        }}
      />
    </WorkspaceShell>
  );
}
