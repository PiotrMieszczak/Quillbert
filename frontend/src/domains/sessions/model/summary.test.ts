import { describe, expect, it } from "vitest";
import { findLine } from "./summary";

const LOG = "They found a ledger.\n\n  Rested.\n \nfound a ledger.\nRested.";
const at = (log: string, number: number, text: string) => {
  const found = findLine(log, { number, text });
  return found && [found.start, log.slice(found.start, found.end)];
};

describe("findLine", () => {
  it("goes by the number, not by where the words first appear", () => {
    expect(at(LOG, 3, "found a ledger.")).toEqual([LOG.lastIndexOf("found"), "found a ledger."]);
    expect(at(LOG, 2, "Rested.")).toEqual([LOG.indexOf("Rested."), "Rested."]);
    expect(at(LOG, 4, "Rested.")).toEqual([LOG.lastIndexOf("Rested."), "Rested."]);
  });

  it("follows a line an edit moved, and gives up on one that changed", () => {
    expect(at(`New first line.\n${LOG}`, 3, "found a ledger.")?.[1]).toBe("found a ledger.");
    expect(at(LOG, 1, "They lost a ledger.")).toBeNull();
  });
});
