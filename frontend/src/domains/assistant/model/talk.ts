import { create } from "zustand";

/** A talk with one NPC in the panel (ADR-0051). `conversationId` null starts a new one. */
export type Talk = {
  campaignId: string;
  characterId: number;
  name: string;
  /** A displayable picture, or null for the name's initial. */
  portrait: string | null;
  conversationId: number | null;
  /** When it was asked for, so asking twice reopens it. */
  at: number;
};

type TalkStore = {
  talk: Talk | null;
  /** Asked for by Quillbert mid-reply; the panel opens it once the reply ends. */
  pending: Talk | null;
  /** The GM's notes on the NPC go with each line while this is on (DEC-004). */
  secret: boolean;
  setSecret: (secret: boolean) => void;
};

export const useTalkStore = create<TalkStore>((set) => ({
  talk: null,
  pending: null,
  secret: false,
  setSecret: (secret) => set({ secret }),
}));

export type TalkWith = { campaignId: string; characterId: number; name: string; portrait: string | null };

/** Opens a talk with an NPC in the panel: a past one by id, or a new one with null. The GM
 *  secret starts off for every talk. */
export function startTalk(who: TalkWith, conversationId: number | null = null) {
  useTalkStore.setState({ talk: { ...who, conversationId, at: Date.now() }, pending: null, secret: false });
}

/** Quillbert's `open_talk`: the talk opens when the reply that asked for it has ended. */
export function requestTalk(who: TalkWith) {
  useTalkStore.setState({ pending: { ...who, conversationId: null, at: Date.now() } });
}

/** Back to Quillbert's chat. */
export function leaveTalk() {
  useTalkStore.setState({ talk: null, pending: null, secret: false });
}

/** "Madame Vespera Vale" → "Vespera"; a title word is skipped. */
const TITLES = new Set(["madame", "madam", "lady", "lord", "sir", "dame", "master", "mistress", "mother", "father", "brother", "sister", "captain", "old", "the", "pan", "pani"]);
export function firstName(name: string) {
  const words = name.trim().split(/\s+/);
  return words.find((word) => !TITLES.has(word.toLowerCase().replace(/[.,]/g, ""))) ?? words[0] ?? name;
}
