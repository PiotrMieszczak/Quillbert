import { useCallback, useMemo, type ComponentType } from "react";
import { Navigate, useNavigate, useParams } from "react-router";
import { formView, reviewView } from "../domains/adventure";
import { setScreenContext } from "../domains/assistant";
import { useAuthStore } from "../domains/auth";
import { useCampaigns, type Campaign } from "../domains/campaign";
import { keepInNotes } from "../domains/cast";
import { crucibleView } from "../domains/crucible";
import { ReplyNotes } from "../domains/library";
import { dropChatDrafts, hasChatDraft, localDay } from "../domains/sessions";
import { Message } from "../screens/message/Message";
import { Adventures } from "../screens/workspace/Adventures";
import { Crucible } from "../screens/workspace/Crucible";
import { Documents } from "../screens/workspace/Documents";
import { Factions } from "../screens/workspace/Factions";
import { Maps } from "../screens/workspace/Maps";
import { MindMap } from "../screens/workspace/MindMap";
import { Npcs } from "../screens/workspace/Npcs";
import { Players } from "../screens/workspace/Players";
import { Quests } from "../screens/workspace/Quests";
import { Regions } from "../screens/workspace/Regions";
import { Sessions } from "../screens/workspace/Sessions";
import type { PageProps } from "../screens/workspace/page";
import { confirmLeave, withoutAsking } from "../lib/place";
import { screenViewContext } from "../lib/screenView";
import { useTitle } from "../lib/title";
import { assistantTools } from "./assistantTools";
import { DocumentToasts } from "./DocumentToasts";
import { DraftReply } from "./DraftReply";
import { pathOf } from "./paths";
import { WorkspaceShell } from "./shell";
import { NAV_ITEMS } from "./shell/navItems";
import { useSignOut } from "./useSignOut";

// Overview is unlisted while it shows fixture data; see navItems `built`.
const VIEWS: Record<string, ComponentType<PageProps>> = {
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

// Sent with each turn: the open page and record (ADR-0046), Crucible's numbers (ADR-0040), an
// adventure's findings (ADR-0053) or unsaved form (ADR-0054), and the GM's date, so "last night" lands on the right day in a session draft.
setScreenContext(() => [...screenViewContext(), ...crucibleView(), ...reviewView(), ...formView(), { description: "today", value: localDay() }]);

/** What follows the page in an address: a record's id or "new", and an NPC's talks. Null when it
 *  makes no sense there. */
function recordIn(view: string, rest: string): Omit<PageProps, "campaign"> | null {
  if (rest === "") return { record: null };
  if (view === "adventures") {
    // A written adventure, or the check of a file.
    const [, check, id] = /^(check\/)?(new|\d+)\/?$/.exec(rest) ?? [];
    return !id || (check && id === "new") ? null : { record: id, checking: Boolean(check) };
  }
  const [, record, talks, talk] = /^(new|\d+)(?:(\/talks)(?:\/(\d+))?)?\/?$/.exec(rest) ?? [];
  if (!record || view === "mindmap") return null;
  if (!talks) return { record };
  return view === "npcs" && record !== "new" ? { record, talk: talk ?? null } : null;
}

/** `/c/:campaignId/:view/:record`. The list holds only the GM's own campaigns, so any other id is "not
 *  found"; the server refuses its data either way (BND-003). */
export function CampaignRoute() {
  const { campaignId = "", view, "*": rest = "" } = useParams();
  const campaigns = useCampaigns();
  const campaign = campaigns.data?.find(({ id }) => id === campaignId);
  if (view === undefined) return <Navigate to={pathOf(campaignId, "documents")} replace />;
  const place = Object.hasOwn(VIEWS, view) ? recordIn(view, rest) : null;
  if (!place) return <Message title="Page not found" text="Nothing lives at this address." />;
  if (campaign) return <Workspace key={campaign.id} campaign={campaign} view={view} place={place} />;
  // A list read before the campaign was made is no proof that it is missing.
  if (campaigns.isFetching) return <Message title="Opening your campaign…" busy />;
  if (campaigns.isError) return <Message title="Couldn’t open this campaign" text={campaigns.error.message} onRetry={() => void campaigns.refetch()} />;
  return <Message title="Campaign not found" text="It may have been deleted, or it belongs to another account." />;
}

function Workspace({ campaign, view, place }: { campaign: Campaign; view: string; place: Omit<PageProps, "campaign"> }) {
  const email = useAuthStore((state) => state.session?.user.email);
  const navigate = useNavigate();
  const signOut = useSignOut();
  useTitle(`${NAV_ITEMS.find((item) => item.id === view)?.label} · ${campaign.name}`);
  const { id: campaignId, name: campaignName, crucible: fightRules } = campaign;

  // Stable per campaign, so a reply in flight keeps the same runner.
  const setView = useCallback(
    (to: string) => {
      const path = pathOf(campaignId, to);
      const here = window.location.pathname + window.location.search;
      // Showing the page that is already open is no step to go back from.
      if (path !== here) void navigate(path, { state: { back: { path: here, label: campaignName } } });
    },
    [campaignId, campaignName, navigate],
  );
  // A tool that changes a page shows it, so the GM sees what Quillbert did (ADR-0040). It has
  // refused by itself where writing would be lost.
  const runTool = useMemo(() => assistantTools(campaignId, (to) => withoutAsking(() => setView(to)), fightRules ?? undefined), [campaignId, setView, fightRules]);

  const View = VIEWS[view];
  return (
    <WorkspaceShell
      campaign={campaign}
      activeView={view}
      pathOf={(id) => pathOf(campaign.id, id)}
      email={email}
      onSignOut={signOut}
      onAddDocuments={() => setView("documents/new")}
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
        keepInNotes(String(characterId), text);
        withoutAsking(() => setView(`npcs/${characterId}`));
        return true;
      }}
      replyExtra={(message, closePanel, ask) => (
        <DraftReply
          campaign={campaign}
          messageId={message.id}
          onShow={(to) => {
            closePanel();
            setView(to);
          }}
          onLeave={closePanel}
          onAsk={ask}
        />
      )}
      replyNote={(message, question, closePanel) => <ReplyNotes campaignId={campaign.id} message={message} question={question} onLeave={closePanel} />}
    >
      <View campaign={campaign} {...place} />
      <DocumentToasts
        key={campaign.id}
        campaignId={campaign.id}
        quiet={View === Documents}
        onView={(documentId) => setView(documentId ? `documents/${documentId}` : "documents")}
      />
    </WorkspaceShell>
  );
}
