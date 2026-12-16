import { describe, expect, it } from "vitest";
import { statLines } from "./statLines";

describe("statLines", () => {
  it("reads one line per section, with the sheet's labels when loaded", () => {
    const sheet = {
      sections: [{ key: "c", label: "Characteristics", fields: [{ key: "STR", label: "Strength", type: "int" as const }] }],
    };
    const stats = { c: { STR: 7 }, skills: { skills: [{ name: "Pilot", level: 2 }, { name: "Gun Combat", level: 1 }] } };
    expect(statLines(stats, sheet)).toEqual([
      { label: "Characteristics", text: "Strength 7" },
      { label: "skills", text: "Pilot 2, Gun Combat 1" },
    ]);
  });
});
