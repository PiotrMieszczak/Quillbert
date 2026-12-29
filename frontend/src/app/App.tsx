import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState, type ComponentType } from "react";
import { signOut, useAuthStore } from "../domains/auth";
import type { Campaign } from "../domains/campaign";
import { clearDraft, keepInNotes, showCharacter } from "../domains/cast";
import { setScreenContext } from "../domains/assistant";
import { crucibleView, resetCrucible } from "../domains/crucible";
import { clearQuestDrafts, showQuest } from "../domains/quests";
import { closeMap } from "../domains/maps";
import { clearRegionDrafts, showRegion } from "../domains/regions";
import { clearConnectionDrafts } from "../domains/relationships";
import { anyUnsaved, dropChatDrafts, hasChatDraft, localDay, openSession, resetSessions } from "../domains/sessions";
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
import { Sessions } from "../screens/workspace/Sessions";
import { Crucible } from "../screens/workspace/Crucible";
// Off for now (#227): the moving background distracted. Restore this import and the
// <AmbientCanvas /> below to bring the scene back; app/ambient/ is kept unchanged.
// import { AmbientCanvas } from "./ambient";
import { screenViewContext } from "../lib/screenView";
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
  sessions: Sessions,
  documents: Documents,
};

// Sent with each turn: the open page and record (ADR-0046), Crucible's numbers (ADR-0040), and
// the GM's date, so "last night" lands on the right day in a session draft.
setScreenContext(() => [...screenViewContext(), ...crucibleView(), { description: "today", value: localDay() }]);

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
  const fightRules = campaign?.crucible ?? undefined;
  // A tool that changes a page shows it, so the GM sees what Quillbert did (ADR-0040).
  const runTool = useMemo(() => assistantTools(campaignId, setView, fightRules), [campaignId, fightRules]);

  useEffect(() => {
    const onHash = () => {
      // Back from `/#connections` leaves no tab in the hash: close Settings with it.
      setSettings(tabFromHash(window.location.hash) !== null);
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  useEffect(() => {
    // Closing or reloading the tab would lose a half-written session log; the browser asks.
    const onUnload = (event: BeforeUnloadEvent) => {
      if (anyUnsaved()) event.preventDefault();
    };
    window.addEventListener("beforeunload", onUnload);
    return () => window.removeEventListener("beforeunload", onUnload);
  }, []);
  if (!ready) return null;
  // A reset link signs the user in; keep them on the form until they pick a new password.
  if (!session || recovering) return <Login />;

  const leave = () => {
    if (anyUnsaved() && !window.confirm("Sign out without saving your session writing?")) return;
    clearDraft();
    clearQuestDrafts();
    clearRegionDrafts();
    clearConnectionDrafts();
    resetSessions();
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
        clearConnectionDrafts();
        closeMap();
        // Session writing and draft cards stay, for when they come back to this campaign.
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
      onLeaveChat={() => {
        if (!hasChatDraft(campaign.id)) return true;
        if (!window.confirm("Start a new conversation and drop the session draft in this one?")) return false;
        dropChatDrafts(campaign.id);
        return true;
      }}
      onKeepInNotes={(characterId, text) => {
        if (!keepInNotes(String(characterId), text)) return false;
        setView("npcs");
        return true;
      }}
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
          onNavigate={(id) => {
            closePanel();
            setView(id);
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
          onShowSessions={() => {
            closePanel();
            setView("sessions");
          }}
          onOpenSession={(id) => {
            if (!openSession(campaign.id, id)) return false;
            closePanel();
            setView("sessions");
            return true;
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
