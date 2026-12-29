import { useCallback, useMemo, useState, type ComponentType } from "react";
import { Navigate, useNavigate, useParams } from "react-router";
import { checkDocument, reviewView } from "../domains/adventure";
import { setScreenContext } from "../domains/assistant";
import { useAuthStore } from "../domains/auth";
import { useCampaigns, type Campaign } from "../domains/campaign";
import { keepInNotes, showCharacter } from "../domains/cast";
import { crucibleView } from "../domains/crucible";
import { showQuest } from "../domains/quests";
import { showRegion } from "../domains/regions";
import { dropChatDrafts, hasChatDraft, localDay, openSession } from "../domains/sessions";
import { Message } from "../screens/message/Message";
import { Adventures } from "../screens/workspace/Adventures";
import { Crucible } from "../screens/workspace/Crucible";
import { Documents, type DocumentFocus } from "../screens/workspace/Documents";
import { Factions } from "../screens/workspace/Factions";
import { Maps } from "../screens/workspace/Maps";
import { MindMap } from "../screens/workspace/MindMap";
import { Npcs } from "../screens/workspace/Npcs";
import { Players } from "../screens/workspace/Players";
import { Quests } from "../screens/workspace/Quests";
import { Regions } from "../screens/workspace/Regions";
import { Sessions } from "../screens/workspace/Sessions";
import { screenViewContext } from "../lib/screenView";
import { useTitle } from "../lib/title";
import { assistantTools } from "./assistantTools";
import { DocumentToasts } from "./DocumentToasts";
import { DraftReply } from "./DraftReply";
import { confirmLeave, withoutAsking } from "./leaving";
import { pathOf } from "./paths";
import { WorkspaceShell } from "./shell";
import { NAV_ITEMS } from "./shell/navItems";
import { useSignOut } from "./useSignOut";

// Overview is unlisted while it shows fixture data; see navItems `built`.
const VIEWS: Record<string, ComponentType<{ campaign: Campaign; focus: DocumentFocus | null; onNavigate: (view: string) => void; onCheck: (documentId: string) => void }>> = {
  npcs: Npcs,
  players: Players,
  factions: Factions,
  quests: Quests,
  regions: Regions,
  maps: Maps,
  mindmap: MindMap,
  crucible: Crucible,
  sessions: Sessions,
  adventures: Adventures,
  documents: Documents,
};

// Sent with each turn: the open page and record (ADR-0046), Crucible's numbers (ADR-0040),
// an adventure's findings (ADR-0053), and
// the GM's date, so "last night" lands on the right day in a session draft.
setScreenContext(() => [...screenViewContext(), ...crucibleView(), ...reviewView(), { description: "today", value: localDay() }]);

/** A page, or one record on it. Only the check of an adventure has an address of its own yet. */
const known = (view: string, part?: string, recordId?: string) => Object.hasOwn(VIEWS, view) && (part === undefined || (view === "adventures" && part === "check" && /^\d+$/.test(recordId ?? "")));

/** `/c/:campaignId/:view`. The list holds only the GM's own campaigns, so any other id is "not
 *  found"; the server refuses its data either way (BND-003). */
export function CampaignRoute() {
  const { campaignId = "", view, part, recordId } = useParams();
  const campaigns = useCampaigns();
  const campaign = campaigns.data?.find(({ id }) => id === campaignId);
  if (view === undefined) return <Navigate to={pathOf(campaignId, "documents")} replace />;
  if (!known(view, part, recordId)) return <Message title="Page not found" text="Nothing lives at this address." />;
  if (campaign) return <Workspace key={campaign.id} campaign={campaign} view={view} />;
  // A list read before the campaign was made is no proof that it is missing.
  if (campaigns.isFetching) return <Message title="Opening your campaign…" busy />;
  if (campaigns.isError) return <Message title="Couldn’t open this campaign" text={campaigns.error.message} onRetry={() => void campaigns.refetch()} />;
  return <Message title="Campaign not found" text="It may have been deleted, or it belongs to another account." />;
}

function Workspace({ campaign, view }: { campaign: Campaign; view: string }) {
  const email = useAuthStore((state) => state.session?.user.email);
  const navigate = useNavigate();
  const signOut = useSignOut();
  // The document a citation chip asked to see; `at` re-triggers the highlight on a repeat click.
  const [focus, setFocus] = useState<DocumentFocus | null>(null);
  useTitle(`${NAV_ITEMS.find((item) => item.id === view)?.label} · ${campaign.name}`);
  const { id: campaignId, name: campaignName, crucible: fightRules } = campaign;

  // Stable per campaign, so a reply in flight keeps the same runner.
  const setView = useCallback(
    (place: string) => {
      const path = pathOf(campaignId, place);
      const here = window.location.pathname + window.location.search;
      // Showing the page that is already open is no step to go back from.
      if (path !== here) void navigate(path, { state: { back: { path: here, label: campaignName } } });
    },
    [campaignId, campaignName, navigate],
  );
  // A tool that changes a page shows it, so the GM sees what Quillbert did (ADR-0040).
  const runTool = useMemo(() => assistantTools(campaignId, setView, fightRules ?? undefined), [campaignId, setView, fightRules]);

  const View = VIEWS[view];
  /** Asks about unsaved writing before the request is made, so a "no" leaves none waiting. */
  const showDocuments = (next: DocumentFocus | null) => {
    if (!confirmLeave()) return;
    setFocus(next);
    withoutAsking(() => setView("documents"));
  };
  const checkFile = (documentId: string) => {
    void checkDocument(campaign.id, documentId);
    setView(`adventures/check/${documentId}`);
  };
  const openDocument = (documentId: string) => showDocuments({ documentId, at: Date.now() });
  return (
    <WorkspaceShell
      campaign={campaign}
      activeView={view}
      pathOf={(id) => pathOf(campaign.id, id)}
      email={email}
      onSignOut={signOut}
      onOpenSource={openDocument}
      onAddDocuments={() => showDocuments({ at: Date.now() })}
      onTool={runTool}
      onLeaveChat={() => {
        if (!hasChatDraft(campaign.id)) return true;
        if (!window.confirm("Start a new conversation and drop the session draft in this one?")) return false;
        dropChatDrafts(campaign.id);
        return true;
      }}
      onKeepInNotes={(characterId, text) => {
        // Asked first, so a "no" leaves no note waiting on the NPC page.
        if (!confirmLeave()) return false;
        if (!keepInNotes(String(characterId), text)) return false;
        withoutAsking(() => setView("npcs"));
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
      <View campaign={campaign} focus={focus} onNavigate={setView} onCheck={checkFile} />
      <DocumentToasts
        key={campaign.id}
        campaignId={campaign.id}
        quiet={View === Documents}
        onView={(documentId) => {
          if (documentId) return openDocument(documentId);
          // The list alone: an old request must not flash a row or reopen the upload popup.
          showDocuments(null);
        }}
      />
    </WorkspaceShell>
  );
}
