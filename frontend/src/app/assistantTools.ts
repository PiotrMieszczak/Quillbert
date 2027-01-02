import { editAdventureFromChat, fetchAdventures, NEW, parseAdventureDraft, pickFixesFromChat, putAdventureInChat, reviewFromChat, showFindingFromChat, type Adventure, type NamedFile } from "../domains/adventure";
import type { Citation, RunTool } from "../domains/assistant";
import { charactersByName, factionsByName, parseAssistantDraft, putInChat, showPortraitFromChat } from "../domains/cast";
import { editNoteFromChat, fetchDocuments, parseNoteDraft, putNoteInChat } from "../domains/library";
import { mapToolFromChat, type FindRecord } from "../domains/maps";
import { parseQuestDraft, putQuestInChat, questsByName } from "../domains/quests";
import { cruciblePlace, openEncounterDraft, replayFromChat, rereadFromChat, runFromChat, setDifficultyFromChat, setPostureFromChat, type Rules } from "../domains/crucible";
import { parseRegionDraft, putRegionInChat, regionsByName } from "../domains/regions";
import { draftConnectionsFromChat, editConnectionFromChat, mindMapFromChat, type FindNamed } from "../domains/relationships";
import { openPageFromChat, UNSAVED } from "./openPage";
import { leavingLosesWork, screenView } from "../lib/screenView";
import { openTalkFromChat } from "./openTalk";
import { setPanelSizeFromChat } from "./shell";
import { draftSessionFromChat, editSessionFromChat, openSessionFromChat, sessionPlace, summariseFromChat } from "../domains/sessions";

/** How a source reads beside a drafted field: "Paal.pdf, p. 4, “Port Authority”". */
const sourceName = (citations: Citation[]) => (label: string) => {
  const citation = citations.find((candidate) => candidate.label === label);
  return (
    citation &&
    [citation.attribution ?? citation.filename, citation.page && `p. ${citation.page}`, citation.heading && `“${citation.heading}”`]
      .filter(Boolean)
      .join(", ")
  );
};

const WHAT: Record<string, string> = {
  open_character_draft: "NPC",
  open_quest_draft: "quest",
  open_region_draft: "place",
  open_session: "session",
  open_session_draft: "session",
  edit_session_draft: "session",
  summarise_session: "session",
  open_encounter_draft: "encounter",
  set_posture: "posture",
  set_difficulty: "difficulty",
  reread_sheets: "sheets",
  run_forecast: "forecast",
  open_replay: "replay",
  set_panel_width: "chat width",
  show_portrait: "portrait",
  open_map: "map",
  link_marker: "marker link",
  open_page: "page",
  open_connection_draft: "connection",
  edit_connection: "connection change",
  review_document: "check",
  show_finding: "finding",
  pick_fixes: "fixes",
  open_adventure_draft: "adventure",
  edit_adventure_draft: "adventure",
  open_mind_map: "mind map",
  open_talk: "talk",
  open_note_draft: "note",
  edit_note: "note change",
};

/** Tools that open no draft, so a bad call reads as a request. */
const REQUESTS = new Set(["set_posture", "set_difficulty", "reread_sheets", "run_forecast", "open_replay", "open_encounter_draft", "set_panel_width", "show_portrait", "open_map", "link_marker", "open_page", "edit_connection", "edit_note", "open_mind_map", "open_talk", "review_document", "show_finding", "pick_fixes"]);

const CRUCIBLE: Record<string, (campaignId: string, args: unknown, rules?: Rules) => Promise<{ text: string; failed: boolean }>> = {
  open_encounter_draft: openEncounterDraft,
  set_posture: async (_, args) => setPostureFromChat(args),
  set_difficulty: (_, args) => setDifficultyFromChat(args),
  reread_sheets: () => rereadFromChat(),
  run_forecast: () => runFromChat(),
  open_replay: (_, args) => replayFromChat(args),
};

/** Finds what a map marker may link to, by exact name. */
const findRecord =
  (campaignId: string): FindRecord =>
  async (type, name) => {
    const by = { character: charactersByName, faction: factionsByName, region: regionsByName }[type];
    return (await by(campaignId, name)).map((record) => Number(record.id));
  };

/** Finds what a connection may join, by exact name. */
const findNamed =
  (campaignId: string): FindNamed =>
  async (type, name) => {
    if (type === "character") return (await charactersByName(campaignId, name)).map((found) => ({ type, id: found.id, name: found.name, isPlayer: found.player !== null }));
    if (type === "quest") return (await questsByName(campaignId, name)).map(({ id, title }) => ({ type, id, name: title }));
    const by = { faction: factionsByName, region: regionsByName }[type];
    return (await by(campaignId, name)).map((found) => ({ type, id: found.id, name: found.name }));
  };

/** The files Quillbert may be asked to check: the campaign's, then the GM's library. A written
 *  adventure's own document goes by the adventure's title. */
const filesOf = async (campaignId: string): Promise<NamedFile[]> => {
  const [here, library, written] = await Promise.all([fetchDocuments({ campaignId }), fetchDocuments("library"), fetchAdventures(campaignId)]);
  const titles = new Map(written.map(({ sourceId, title }) => [sourceId, title]));
  return [...here, ...library].filter(({ isNote }) => !isNote).map(({ id, name, status }) => ({ id, name: titles.get(id) ?? name, ready: status === "Indexed" }));
};

/** Runs the UI tools Quillbert may call (ADR-0037): an NPC or player draft, a quest draft, a
 *  place draft, a whole adventure (ADR-0055), a session to open, draft, change or summarise, a change to the Crucible page (ADR-0040),
 *  the chat's width, a portrait, a map and its marker's link (ADR-0043), any page or record by
 *  name (ADR-0046), a connection between two records to draft or change (ADR-0048), the mind map (ADR-0050),
 *  the check of an adventure, its findings (ADR-0053) and the fixes picked from it (ADR-0057), changes to a written one (ADR-0054), a note to save (ADR-0060), or changes to a saved one (ADR-0061).
 *  Each changes only what is on screen: a draft shows as a card under the reply, a Crucible tool
 *  shows that page through `showView`, in the stat block of the campaign's `rules`, a session tool
 *  the Sessions page, and nothing is saved until the GM clicks. */
export function assistantTools(campaignId: string | null, showView: (view: string) => void = () => {}, rules?: Rules): RunTool {
  return (call, citations) => {
    const what = WHAT[call.name];
    if (!what) return { text: `Quillbert asked for an action this app doesn’t have (${call.name}).`, failed: true };
    let args: unknown;
    try {
      // A tool with no parameters may arrive with no arguments at all.
      args = JSON.parse(call.args.trim() || "{}");
    } catch {
      return { text: `Quillbert’s ${what} ${REQUESTS.has(call.name) ? "request" : "draft"} was malformed, so nothing opened. Ask again.`, failed: true };
    }
    if (call.name === "set_panel_width") return setPanelSizeFromChat(args);
    if (call.name === "show_portrait") {
      if (!campaignId) return { text: "Open a campaign first.", failed: true };
      if (leavingLosesWork()) return { text: UNSAVED, failed: true };
      return showPortraitFromChat(campaignId, args, (id, isPlayer) => showView(`${isPlayer ? "players" : "npcs"}/${id}`));
    }
    if (call.name === "open_map" || call.name === "link_marker") {
      if (!campaignId) return { text: "Open a campaign first.", failed: true };
      // The map itself says which marker is unsaved.
      if (leavingLosesWork() && screenView()?.page !== "maps") return { text: UNSAVED, failed: true };
      return mapToolFromChat(call.name, campaignId, args, findRecord(campaignId)).then(({ place, ...result }) => {
        if (place) showView(place);
        return result;
      });
    }
    if (call.name === "open_page") {
      if (!campaignId) return { text: "Open a campaign first.", failed: true };
      return openPageFromChat(campaignId, args, showView);
    }
    if (call.name === "open_talk") {
      if (!campaignId) return { text: "Open a campaign first.", failed: true };
      return openTalkFromChat(campaignId, args);
    }
    if (call.name === "open_mind_map") {
      if (!campaignId) return { text: "Open a campaign first.", failed: true };
      return mindMapFromChat(args, findNamed(campaignId), showView);
    }
    if (call.name === "open_connection_draft" || call.name === "edit_connection") {
      if (!campaignId) return { text: "Open a campaign first.", failed: true };
      const place = { sourceName: sourceName(citations), messageId: call.messageId, callId: call.id };
      if (call.name === "edit_connection") return editConnectionFromChat(campaignId, args, findNamed(campaignId), showView, place);
      return draftConnectionsFromChat(campaignId, args, findNamed(campaignId), place);
    }
    if (call.name === "review_document" || call.name === "show_finding" || call.name === "pick_fixes") {
      if (!campaignId) return { text: "Open a campaign first.", failed: true };
      if (leavingLosesWork()) return { text: UNSAVED, failed: true };
      const view = screenView();
      const openId = view?.page === "adventures" && view.checking && view.recordId != null ? String(view.recordId) : null;
      if (call.name === "show_finding") return showFindingFromChat(campaignId, args, openId, showView);
      const written = async (is: (adventure: Adventure) => boolean) => (await fetchAdventures(campaignId)).find(is) ?? null;
      if (call.name === "pick_fixes") return pickFixesFromChat(campaignId, args, openId, (sourceId) => written((one) => one.sourceId === sourceId), showView);
      // With no name, the open one is meant: the file, or the document of the adventure being read.
      const onPage = async () => openId ?? (view?.page === "adventures" && view.recordId != null ? ((await written(({ id }) => id === String(view.recordId)))?.sourceId ?? null) : null);
      return onPage().then(
        (id) => reviewFromChat(campaignId, args, () => filesOf(campaignId), id, showView),
        () => ({ text: "Couldn’t look up your adventures. Check your connection and ask again.", failed: true }),
      );
    }
    if (call.name === "edit_adventure_draft") {
      if (!campaignId) return { text: "Open a campaign first.", failed: true };
      if (leavingLosesWork()) return { text: UNSAVED, failed: true };
      const view = screenView();
      const written = view?.page === "adventures" && !view.checking ? view : null;
      const openId = written?.creating ? NEW : written?.recordId != null ? String(written.recordId) : null;
      return editAdventureFromChat(campaignId, args, findNamed(campaignId), openId, showView);
    }
    if (call.name in CRUCIBLE) {
      if (!campaignId) return { text: "Open a campaign first.", failed: true };
      if (leavingLosesWork()) return { text: UNSAVED, failed: true };
      return CRUCIBLE[call.name](campaignId, args, rules).then((result) => {
        if (!result.failed) showView(cruciblePlace());
        return result;
      });
    }
    if (call.name === "open_session_draft") {
      if (!campaignId) return { text: "Open a campaign first.", failed: true };
      return draftSessionFromChat(campaignId, args, sourceName(citations), call.messageId, call.id);
    }
    if (call.name === "open_session" || call.name === "edit_session_draft" || call.name === "summarise_session") {
      if (!campaignId) return { text: "Open a campaign first.", failed: true };
      if (leavingLosesWork()) return { text: UNSAVED, failed: true };
      const done =
        call.name === "open_session"
          ? openSessionFromChat(campaignId, args)
          : call.name === "summarise_session"
            ? summariseFromChat(campaignId, args)
            : editSessionFromChat(campaignId, args, sourceName(citations), call.messageId, call.id);
      return done.then((result) => {
        if (!result.failed) showView(sessionPlace(campaignId));
        return result;
      });
    }
    if (call.name === "open_region_draft") {
      const place = parseRegionDraft(args, sourceName(citations));
      if ("error" in place) return { text: `Quillbert’s place draft couldn’t open: ${place.error}`, failed: true };
      if (!campaignId) return { text: "Open a campaign first.", failed: true };
      if (!call.messageId) return { text: "Quillbert’s draft arrived without its reply, so nothing opened. Ask again.", failed: true };
      putRegionInChat(place, campaignId, call.messageId, call.id);
      return { text: `Drafted ${place.region.name}.`, failed: false };
    }
    if (call.name === "open_adventure_draft") {
      const adventure = parseAdventureDraft(args, sourceName(citations));
      if ("error" in adventure) return { text: `Quillbert’s adventure draft couldn’t open: ${adventure.error}`, failed: true };
      if (!campaignId) return { text: "Open a campaign first.", failed: true };
      if (!call.messageId) return { text: "Quillbert’s draft arrived without its reply, so nothing opened. Ask again.", failed: true };
      putAdventureInChat(adventure, campaignId, call.messageId, call.id);
      return { text: `Drafted ${adventure.draft.title}.`, failed: false };
    }
    if (call.name === "open_note_draft") {
      const note = parseNoteDraft(args, citations);
      if ("error" in note) return { text: `Quillbert’s note couldn’t open: ${note.error}`, failed: true };
      if (!campaignId) return { text: "Open a campaign first.", failed: true };
      if (!call.messageId) return { text: "Quillbert’s draft arrived without its reply, so nothing opened. Ask again.", failed: true };
      putNoteInChat(note, campaignId, call.messageId, call.id);
      return { text: `Drafted a note: ${note.title}.`, failed: false };
    }
    if (call.name === "edit_note") {
      if (!campaignId) return { text: "Open a campaign first.", failed: true };
      if (leavingLosesWork()) return { text: UNSAVED, failed: true };
      const view = screenView();
      const openId = view?.page === "documents" && view.recordId != null ? String(view.recordId) : null;
      return editNoteFromChat(campaignId, args, citations, openId).then(({ place, ...result }) => {
        if (place) showView(place);
        return result;
      });
    }
    if (call.name === "open_quest_draft") {
      const quest = parseQuestDraft(args, sourceName(citations));
      if ("error" in quest) return { text: `Quillbert’s quest draft couldn’t open: ${quest.error}`, failed: true };
      if (!campaignId) return { text: "Open a campaign first.", failed: true };
      if (!call.messageId) return { text: "Quillbert’s draft arrived without its reply, so nothing opened. Ask again.", failed: true };
      putQuestInChat(quest, campaignId, call.messageId, call.id);
      return { text: `Drafted ${quest.quest.title}.`, failed: false };
    }
    const parsed = parseAssistantDraft(args, sourceName(citations));
    if ("error" in parsed) return { text: `Quillbert’s NPC draft couldn’t open: ${parsed.error}`, failed: true };
    if (!campaignId) return { text: "Open a campaign first.", failed: true };
    if (!call.messageId) return { text: "Quillbert’s draft arrived without its reply, so nothing opened. Ask again.", failed: true };
    // One card per call; a reply may draft several characters (ADR-0037).
    putInChat(parsed, campaignId, call.messageId, call.id);
    return { text: `Drafted ${parsed.draft.name}.`, failed: false };
  };
}
