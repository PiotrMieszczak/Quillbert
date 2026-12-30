import { beforeEach, describe, expect, it, vi } from "vitest";
import { pickFixesFromChat, reviewFromChat, showFindingFromChat } from "./fromChat";
import { reviewView } from "./reviewView";
import { checkOf, endCheck, resetChecks, showing, startCheck } from "./store";
import { ALL_PAGES, pagesRead, type Review } from "./types";

const checkDocument = vi.hoisted(() => vi.fn());
vi.mock("../api/checkDocument", () => ({ checkDocument }));
const makeAdventure = vi.hoisted(() => vi.fn());
vi.mock("../api/makeAdventure", () => ({ makeAdventure }));

const quote = { text: "The abbot has the key.", pageFrom: 2, pageTo: 2, heading: null };
const review: Review = {
  documentId: "7",
  filename: "The Drowned Bell.pdf",
  unreadable: 0,
  scenes: [{ title: "The village", at: quote, start: 0 }],
  hooks: [{ title: "The bell", kind: "social", draw: "It rings at night.", missing: "a reward", quote }],
  holes: [{ kind: "motive", problem: "Nobody says why.", quotes: [quote], idea: null, scene: 0 }],
  endings: [],
  ideas: [],
};
const file = (id: string, name: string, ready = true) => ({ id, name, ready });
const files = async () => [file("7", "The Drowned Bell.pdf"), file("8", "Bell tower.md"), file("9", "Harbour.pdf", false)];
const show = vi.fn();
const ask = (args: object, openId: string | null = null) => reviewFromChat("c1", args, files, openId, show);

beforeEach(() => {
  resetChecks();
  checkDocument.mockReset();
  show.mockReset();
  makeAdventure.mockReset();
});

describe("review_document", () => {
  it("checks the file a name means, without its ending or capitals", async () => {
    expect(await ask({ filename: "the drowned bell", pageFrom: 3, pageTo: 9 })).toMatchObject({ failed: false });
    expect(checkDocument).toHaveBeenCalledWith("c1", "7", { from: 3, to: 9 });
    expect(show).toHaveBeenCalledWith("adventures/check/7");
  });

  it("takes the open file when no name is given", async () => {
    await ask({ filename: "" }, "8");
    expect(checkDocument).toHaveBeenCalledWith("c1", "8", ALL_PAGES);
  });

  it.each([
    ["a name two files hold", { filename: "bell" }, "Say which one"],
    ["a name no file has", { filename: "Phandelver" }, "No file named Phandelver"],
    ["no name and no open file", { filename: "" }, "Say which file"],
    ["a file still being read", { filename: "Harbour" }, "not ready yet"],
  ])("checks nothing for %s", async (_, args, said) => {
    expect(await ask(args)).toEqual({ failed: true, text: expect.stringContaining(said) });
    expect(checkDocument).not.toHaveBeenCalled();
    expect(show).not.toHaveBeenCalled();
  });
});

describe("a finished check", () => {
  beforeEach(() => {
    const run = startCheck("c1", "7", ALL_PAGES)!;
    showing("c1", "7");
    endCheck("c1", "7", run, { review });
  });

  it("opens the finding Quillbert names by its number", () => {
    expect(showFindingFromChat("c1", { kind: "hole", number: 1 }, "7", show)).toMatchObject({ failed: false });
    expect(show).toHaveBeenCalledWith("adventures/check/7?finding=hole-1");
  });

  it.each([
    [{ kind: "hole", number: 2 }, "7"],
    [{ kind: "scene", number: 1 }, "7"],
    [{ kind: "hole", number: 1 }, null],
  ])("opens nothing for %j on %s", (args, openId) => {
    expect(showFindingFromChat("c1", args, openId, show)).toMatchObject({ failed: true });
    expect(show).not.toHaveBeenCalled();
  });

  it("tells Quillbert the findings in the order shown, only while its page is open", () => {
    expect(JSON.parse(reviewView()[0].value)).toEqual({
      holes: [{ picked: false, kind: "motive", problem: "Nobody says why.", idea: null, scene: "The village", page: 2 }],
      hooks: [{ title: "The bell", missing: "a reward", page: 2 }],
      newHooks: [],
      making: null,
    });
    showing(null);
    expect(reviewView()).toEqual([]);
  });
});

describe("pick_fixes", () => {
  const hole = { ...review.holes[0], idea: "He owes a debt." };
  const written = vi.fn(async () => null);
  const pickThem = (args: object, openId: string | null = "7") => pickFixesFromChat("c1", args, openId, written, show);
  beforeEach(() => {
    const run = startCheck("c1", "7", ALL_PAGES)!;
    showing("c1", "7");
    endCheck("c1", "7", run, { review: { ...review, holes: [review.holes[0], hole, hole], ideas: ["A scholar asks."] } });
  });

  it("ticks what is named and says so to Quillbert, without starting", async () => {
    expect(await pickThem({ holes: [3, 2], newHooks: [1], then: "wait" })).toEqual({ failed: false, text: "Ticked 2 fixes and 1 new hook." });
    expect(checkOf("c1", "7")).toMatchObject({ picked: { holes: [1, 2], ideas: [0] } });
    const view = JSON.parse(reviewView()[0].value);
    expect(view.holes.map((one: { picked: boolean }) => one.picked)).toEqual([false, true, true]);
    expect(view.newHooks).toEqual([{ picked: true, idea: "A scholar asks." }]);
    await pickThem({ holes: [2], newHooks: [], then: "wait" });
    expect(checkOf("c1", "7")).toMatchObject({ picked: { holes: [1], ideas: [] } });
    expect(makeAdventure).not.toHaveBeenCalled();
  });

  it("starts only when asked to", async () => {
    expect((await pickThem({ holes: [2], newHooks: [], then: "make" })).text).toContain("nothing is saved");
    expect(makeAdventure).toHaveBeenCalledWith("c1", "7", null);
  });

  it.each([
    [{ holes: [4], newHooks: [], then: "make" }, "7"],
    [{ holes: [1], newHooks: [], then: "make" }, "7"],
    [{ holes: "all", newHooks: [], then: "make" }, "7"],
    [{ holes: [2], newHooks: [], then: "make" }, null],
  ])("ticks nothing for %j on %s", async (args, openId) => {
    expect((await pickThem(args, openId)).failed).toBe(true);
    expect(checkOf("c1", "7")).toMatchObject({ picked: { holes: [], ideas: [] } });
    expect(makeAdventure).not.toHaveBeenCalled();
  });
});

describe("a running check", () => {
  it("is not started twice, and a dropped one leaves nothing behind", () => {
    const run = startCheck("c1", "7", ALL_PAGES)!;
    expect(startCheck("c1", "7", ALL_PAGES)).toBeNull();
    resetChecks();
    endCheck("c1", "7", run, { review });
    expect(checkOf("c1", "7")).toBeUndefined();
  });
});

describe("pagesRead", () => {
  it.each([
    [ALL_PAGES, 62, 0, "62 pages read, all of them"],
    [ALL_PAGES, null, 0, "Read whole"],
    [{ from: 3, to: 9 }, 62, 0, "Pages 3 to 9 read"],
    [ALL_PAGES, 62, 2, "62 pages read. 2 pages could not be read, so a clue there is missing here"],
  ])("%j of %s with %s unreadable", (pages, count, unreadable, said) => {
    expect(pagesRead(pages, count, unreadable)).toBe(said);
  });
});
