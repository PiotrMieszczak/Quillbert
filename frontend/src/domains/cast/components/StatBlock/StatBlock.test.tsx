// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Sheet, Stats } from "../../model/types";
import { dndModifier } from "./modifier";
import { ratingGroups } from "./ratingGroups";
import { StatBlock } from "./StatBlock";

// jsdom hides popovers and has no showPopover.
HTMLElement.prototype.showPopover = function () {
  this.style.display = "block";
};

afterEach(cleanup);

const SHEET: Sheet = {
  sections: [
    {
      key: "characteristics",
      label: "Characteristics",
      fields: [{ key: "STR", label: "Strength", type: "int", min: 0, max: 15 }],
    },
    {
      key: "skills",
      label: "Skills",
      fields: [
        {
          key: "skills",
          label: "Skill",
          type: "list",
          itemFields: [
            { key: "name", label: "Name", type: "text" },
            { key: "level", label: "Level", type: "int", min: 0, max: 4 },
          ],
        },
      ],
    },
  ],
};

describe("StatBlock", () => {
  it("shows values by section and field, leaving the unset ones empty", () => {
    render(<StatBlock sheet={SHEET} stats={{ skills: { skills: [{ name: "Pilot", level: 2 }] } }} onChange={() => {}} />);

    expect((screen.getByLabelText("Strength") as HTMLInputElement).value).toBe("");
    expect(screen.getByDisplayValue("Pilot")).toBeTruthy();
    expect((screen.getByLabelText("Level") as HTMLInputElement).value).toBe("2");
  });

  it("shows stats saved before the sheet as empty instead of breaking", () => {
    const legacy = { characteristics: 7, skills: { skills: "Pilot 1" } } as unknown as Stats;
    render(<StatBlock sheet={SHEET} stats={legacy} onChange={() => {}} />);

    expect((screen.getByLabelText("Strength") as HTMLInputElement).value).toBe("");
    expect(screen.getByText("None yet")).toBeTruthy();
  });

  it("lists many numbers as name and rating, in the sheet's order, when all are shown", () => {
    const names = Array.from({ length: 13 }, (_, at) => `Skill ${at + 1}`);
    const sheet: Sheet = {
      sections: [{ key: "skills", label: "Skills", fields: names.map((label, at) => ({ key: `s${at}`, label, type: "int" })) }],
    };
    render(<StatBlock sheet={sheet} stats={{ skills: { s12: 2 } }} onChange={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Show all 13" }));

    expect(screen.getAllByRole("spinbutton").map((input) => input.getAttribute("aria-label"))).toEqual(names);
    expect((screen.getByLabelText("Skill 13") as HTMLInputElement).value).toBe("2");
  });

  it("writes a number under its section and drops a cleared field", () => {
    const onChange = vi.fn();
    render(<StatBlock sheet={SHEET} stats={{ characteristics: { STR: 7 } }} onChange={onChange} />);

    fireEvent.change(screen.getByLabelText("Strength"), { target: { value: "9" } });
    expect(onChange).toHaveBeenLastCalledWith({ characteristics: { STR: 9 } });
    fireEvent.change(screen.getByLabelText("Strength"), { target: { value: "" } });
    expect(onChange).toHaveBeenLastCalledWith({ characteristics: {} });
  });

  it("adds and removes rows of a list field", () => {
    const onChange = vi.fn();
    const stats = { skills: { skills: [{ name: "Pilot" }] } };
    render(<StatBlock sheet={SHEET} stats={stats} onChange={onChange} />);

    fireEvent.click(screen.getByRole("button", { name: "Add skill" }));
    expect(onChange).toHaveBeenLastCalledWith({ skills: { skills: [{ name: "Pilot" }, {}] } });
    fireEvent.click(screen.getByRole("button", { name: "Remove Skill row 1" }));
    expect(onChange).toHaveBeenLastCalledWith({ skills: {} });
  });

  it("puts a skill's specialities under it, named without the skill", () => {
    const field = (key: string, label: string) => ({ key, label, type: "int" as const });
    const groups = ratingGroups([
      field("electronics", "Electronics"),
      field("electronics_comms", "Electronics (Comms)"),
      field("electronics_sensors", "Electronics (Sensors)"),
      field("explosives", "Explosives"),
      field("stray", "Pilot (Spacecraft)"),
    ]);

    expect(groups.map((group) => group.map((rated) => rated.label))).toEqual([
      ["Electronics", "Comms", "Sensors"],
      ["Explosives"],
      ["Pilot (Spacecraft)"],
    ]);
  });
});

describe("StatBlock rated lists", () => {
  const skills = Array.from({ length: 14 }, (_, n) => ({ key: `s${n}`, label: `Skill ${n}`, type: "int" as const, min: 0, max: 4 }));
  const sheet: Sheet = { sections: [{ key: "skills", label: "Skills", fields: skills }] };

  it("shows only the skills the character has, adds one from the picker, and can show all", () => {
    const onChange = vi.fn();
    render(<StatBlock sheet={sheet} stats={{ skills: { s3: 2 } }} onChange={onChange} />);

    expect(screen.getByLabelText("Skill 3")).toBeTruthy();
    expect(screen.queryByLabelText("Skill 4")).toBeNull();
    fireEvent.change(screen.getByRole("combobox", { name: "Add" }), { target: { value: "skill 4" } });
    fireEvent.click(screen.getByRole("option", { name: "Skill 4" }));
    expect(onChange).toHaveBeenCalledWith({ skills: { s3: 2, s4: 0 } });
    fireEvent.click(screen.getByRole("button", { name: "Show all 14" }));
    expect(screen.getByLabelText("Skill 4")).toBeTruthy();
  });
});

describe("StatBlock hideEmpty", () => {
  it("hides empty sections behind an Add button that opens them", () => {
    render(<StatBlock sheet={SHEET} stats={{ skills: { skills: [{ name: "Pilot", level: 2 }] } }} onChange={() => {}} hideEmpty />);

    expect(screen.queryByLabelText("Strength")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Characteristics" }));
    expect(screen.getByLabelText("Strength")).toBeTruthy();
  });
});

describe("StatBlock ability tiles", () => {
  it("carry the short key for narrow tiles while the field keeps its full name", () => {
    const { container } = render(<StatBlock sheet={SHEET} stats={{ characteristics: { STR: 9 } }} onChange={() => {}} modifier={dndModifier} />);

    expect(screen.getByLabelText("Strength")).toBeTruthy();
    expect(screen.getByTitle("Strength").textContent).toContain("STR");
    expect(container.querySelector("[aria-hidden]")).toBeTruthy();
  });
});

describe("StatBlock weapons", () => {
  it("shows an empty weapon table even when empty sections are hidden", () => {
    const itemFields = [{ key: "name", label: "Weapon", type: "text" as const }, { key: "damage", label: "Damage", type: "text" as const }];
    const sheet = { sections: [...SHEET.sections, { key: "combat", label: "Combat", fields: [{ key: "weapons", label: "Weapon", type: "list" as const, itemFields }] }] };
    render(<StatBlock sheet={sheet} stats={{}} onChange={() => {}} hideEmpty />);
    expect(screen.getByRole("columnheader", { name: "Damage" })).toBeTruthy();
    expect(screen.queryByLabelText("Strength")).toBeNull();
  });
});

describe("dndModifier", () => {
  const ability = { key: "STR", label: "Strength", type: "int" as const };
  it("gives a signed modifier for the six abilities and none for other tiles", () => {
    expect(dndModifier(ability, 8)).toBe("\u22121");
    expect(dndModifier(ability, 17)).toBe("+3");
    expect(dndModifier(ability, undefined)).toBe("\u2014");
    expect(dndModifier({ key: "ac", label: "Armor Class", type: "int" }, 13)).toBeNull();
  });
});
