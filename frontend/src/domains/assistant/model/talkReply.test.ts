import { describe, expect, it } from "vitest";
import { firstName } from "./talk";
import { parseGmLine, parseTalkReply } from "./talkReply";

describe("parseTalkReply", () => {
  it("splits speech from gestures", () => {
    expect(parseTalkReply('*Taps the fan.*\n"Speak, then."').lines).toEqual([
      { kind: "gesture", text: "Taps the fan." },
      { kind: "speech", text: '"Speak, then."' },
    ]);
  });

  it("reads both branches of a check, in any language around them", () => {
    const reply = parseTalkReply('„Od kuriera.”\n[Insight — success] Jej pauza jest wyćwiczona.\n[failure] Wydaje się spokojna.');
    expect(reply.lines).toEqual([{ kind: "speech", text: "„Od kuriera.”" }]);
    expect(reply.check).toEqual({ skill: "Insight", success: "Jej pauza jest wyćwiczona.", failure: "Wydaje się spokojna." });
  });

  it("keeps a DC the GM gave inside the skill", () => {
    expect(parseTalkReply("[Insight DC 15 — success] A tell.\n[Insight — failure] Calm.").check).toEqual({
      skill: "Insight DC 15",
      success: "A tell.",
      failure: "Calm.",
    });
  });

  it("reads a gesture that shares a line with speech", () => {
    expect(parseTalkReply("“Then prove it.”*He taps the staff.*").lines).toEqual([
      { kind: "speech", text: "“Then prove it.”" },
      { kind: "gesture", text: "He taps the staff." },
    ]);
  });

  it("keeps what the reply made up apart, after a check too", () => {
    const reply = parseTalkReply("„Księga ze składu farbiarzy.”\n[Insight — success] A tell.\n[failure] Calm.\n[New: skład farbiarzy; 40 sztuk złota]");
    expect(reply.news).toEqual(["skład farbiarzy; 40 sztuk złota"]);
    expect(reply.check?.failure).toBe("Calm.");
    expect(reply.lines).toEqual([{ kind: "speech", text: "„Księga ze składu farbiarzy.”" }]);
  });

  it("takes a New mark that shares a line with speech", () => {
    const reply = parseTalkReply("„Połowę z góry.” [New: dowód na Radę; sto sztuk złota]");
    expect(reply.news).toEqual(["dowód na Radę; sto sztuk złota"]);
    expect(reply.lines).toEqual([{ kind: "speech", text: "„Połowę z góry.”" }]);
  });

  it("has no check without a success line", () => {
    expect(parseTalkReply('"No."\n[failure] Nothing.').check).toBeNull();
  });
});

describe("parseGmLine", () => {
  it("takes the GM's asides out of the players' words", () => {
    expect(parseGmLine("[Insight — success] Who else has the map?")).toEqual({
      notes: ["Insight — success"],
      text: "Who else has the map?",
    });
  });
});

describe("firstName", () => {
  it("skips a title", () => {
    expect(firstName("Madame Vespera Vale")).toBe("Vespera");
    expect(firstName("Malrec")).toBe("Malrec");
  });
});
