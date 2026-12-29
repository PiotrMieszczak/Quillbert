// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { leaveTalk } from "../domains/assistant";
import { useTalkStore } from "../domains/assistant/model/talk";
import { assistantTools } from "./assistantTools";

const npc = (id: number, name: string, isPlayer = false) => ({
  id,
  name,
  isPlayer,
  relationship: "ally",
  role: null,
  level: null,
  location: null,
  tags: [],
  portraitUrl: null,
  playerProfile: isPlayer ? {} : null,
});
const characters = [npc(1, "Vespera Vale"), npc(2, "Bram", true), npc(3, "Twin"), npc(4, "Twin")];

describe("open_talk", () => {
  const talk = (args: object) => assistantTools("c1")({ id: "t1", name: "open_talk", args: JSON.stringify(args), messageId: "57" }, []);

  beforeEach(() => {
    leaveTalk();
    vi.stubGlobal("fetch", async () =>
      new Response(JSON.stringify({ items: characters, nextCursor: null }), { status: 200, headers: { "Content-Type": "application/json" } }),
    );
  });

  it("asks for a talk with the NPC of that exact name, to open after the reply", async () => {
    expect(await talk({ name: "vespera vale" })).toEqual({ text: "Opened a talk with Vespera Vale.", failed: false });
    expect(useTalkStore.getState().pending).toMatchObject({ campaignId: "c1", characterId: 1, name: "Vespera Vale", conversationId: null });
    expect(useTalkStore.getState().talk).toBeNull();
  });

  it.each([
    [{ name: "Vesper" }, "There is no NPC named Vesper in this campaign. Did you mean another NPC, or should Quillbert create Vesper first?"],
    [{ name: "Bram" }, "There is no NPC named Bram in this campaign. Did you mean another NPC, or should Quillbert create Bram first?"],
    [{ name: "Twin" }, "2 NPCs are named Twin. Open the talk from one’s page."],
    [{}, "Quillbert asked for a talk without naming the NPC."],
  ])("opens nothing for %j", async (args, text) => {
    expect(await talk(args)).toEqual({ text, failed: true });
    expect(useTalkStore.getState().pending).toBeNull();
  });
});
