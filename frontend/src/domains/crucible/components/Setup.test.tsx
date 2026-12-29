// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { edit, enterCampaign, openNew, resetCrucible, useCrucible } from "../model/store";
import { blankFighter } from "../model/types";
import { inCampaign } from "../../../lib/inCampaign";
import { EncounterList } from "./EncounterList";
import { Setup } from "./Setup";

const member = { isPlayer: true, level: null, role: "" };
vi.mock("../api/crucible", () => ({
  fetchDifficulty: async () => ({
    budget: { "1": [50, 75, 100] },
    creatures: [{ cr: "1/4", xp: 50, ac: [5, 18], hp: [5, 33], damage: [2, 12] }, { cr: "1", xp: 200, ac: [6, 19], hp: [11, 85], damage: [3, 22] }],
    credit: "SRD 5.2.1",
  }),
  useCast: () => ({ data: [{ ...member, id: "7", name: "Tomas", portraitUrl: null }, { ...member, id: "8", name: "Lena", portraitUrl: "/lena?v=2" }] }),
  fetchSheet: vi.fn(),
}));
vi.mock("../../cast", () => ({ usePortrait: (url: string | null) => ({ data: url ? `blob:${url}` : undefined }) }));

describe("Setup", () => {
  beforeEach(() => {
    resetCrucible();
    openNew();
    const add = (name: string, characterId: number) => ({ ...blankFighter("party", name, []), characterId, hp: null });
    edit((draft) => ({ ...draft, combatants: [add("Tomas Vey", 7), add("Lena Orlov", 8)] }));
    render(<QueryClientProvider client={new QueryClient()}><Setup campaignId="c1" /></QueryClientProvider>);
  });
  afterEach(cleanup);

  it("shows a character's portrait, or initials without one", () => {
    expect(screen.getByLabelText("Edit Lena Orlov").querySelector("img")?.getAttribute("src")).toBe("blob:/lena?v=2");
    expect(screen.getByLabelText("Edit Tomas Vey").querySelector("img")).toBeNull();
    expect(screen.getByText("TV")).toBeTruthy();
  });

  it("asks for a missing HP instead of showing a number", () => {
    const row = screen.getByLabelText("Edit Lena Orlov");
    expect(row.textContent).toContain("HP missing");
    expect(row.textContent).toContain("Fill HP");
    fireEvent.click(row);
    expect((screen.getByLabelText("HP") as HTMLInputElement).value).toBe("");
    fireEvent.change(screen.getByLabelText("HP"), { target: { value: "22" } });
    expect((screen.getByLabelText("HP") as HTMLInputElement).value).toBe("22");
  });
});

describe("Setup's stat block", () => {
  beforeEach(() => {
    resetCrucible();
    enterCampaign("c1");
    openNew();
    edit((draft) => ({ ...draft, combatants: [{ ...blankFighter("party", "Mira", []), characterId: 7, multiattack: 3, multiattackFrom: "Wojownik 17", spells: ["Shield"], attacks: [{ name: "Miecz", toHit: 11, damage: "2d6+5" }, { name: "Kusza", toHit: 8, damage: "" }] }] }));
    render(<QueryClientProvider client={new QueryClient()}><Setup campaignId="c1" /></QueryClientProvider>);
    fireEvent.click(screen.getByLabelText("Edit Mira"));
  });
  afterEach(cleanup);
  const mira = () => useCrucible.getState().draft!.combatants[0];

  it("takes spell names typed a key at a time", () => {
    const box = () => screen.getByLabelText(/^Spells/) as HTMLInputElement;
    fireEvent.change(box(), { target: { value: "" } });
    for (const key of "Fire Bolt, Kula ognia") fireEvent.change(box(), { target: { value: box().value + key } });
    expect(box().value).toBe("Fire Bolt, Kula ognia");
    expect(mira().spells).toEqual(["Fire Bolt", "Kula ognia"]);
  });

  it("edits every slot level and every attack", () => {
    fireEvent.change(screen.getByLabelText("Level 9 slots"), { target: { value: "1" } });
    expect(mira().slots).toEqual({ "9": 1 });
    fireEvent.change(screen.getAllByLabelText("Damage")[1], { target: { value: "1d10+2" } });
    expect(mira().attacks.map((a) => a.damage)).toEqual(["2d6+5", "1d10+2"]);
    fireEvent.click(screen.getByLabelText("Remove Miecz"));
    expect(mira().attacks.map((a) => a.name)).toEqual(["Kusza"]);
  });

  it("says where a worked-out number of attacks comes from, until it is typed over", () => {
    expect(screen.getByText("Worked out from Wojownik 17.")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Attacks a turn"), { target: { value: "2" } });
    expect(mira()).toMatchObject({ multiattack: 2, multiattackFrom: "" });
    expect(screen.queryByText(/Worked out/)).toBeNull();
  });
});

describe("Setup in a Traveller campaign", () => {
  beforeEach(() => {
    resetCrucible();
    enterCampaign("c1", "traveller");
    openNew();
    edit((draft) => ({ ...draft, combatants: [blankFighter("party", "Lena Orlov", [], "traveller")] }));
    render(<QueryClientProvider client={new QueryClient()}><Setup campaignId="c1" /></QueryClientProvider>);
  });
  afterEach(cleanup);

  it("asks for Traveller's values with Traveller's examples, and no D&D ones", () => {
    const row = screen.getByLabelText("Edit Lena Orlov");
    expect(row.textContent).toContain("STR 7 · DEX 7 · END 7 · bare hands, 1D");
    expect(row.textContent).toContain("No weapon");
    expect(screen.queryByText("How the party plays")).toBeNull();
    fireEvent.click(row);
    for (const label of ["AC", "HP", "To hit", "Level", "Spells (SRD names, comma separated)"]) expect(screen.queryByLabelText(label)).toBeNull();
    fireEvent.click(screen.getByText("Add weapon"));
    expect(screen.getByPlaceholderText("Autopistol")).toBeTruthy();
    fireEvent.change(screen.getByPlaceholderText("3D-3"), { target: { value: "3D-3" } });
    fireEvent.click(screen.getByText("Melee"));
    expect(screen.getByPlaceholderText("Blade")).toBeTruthy();
    expect(useCrucible.getState().draft!.combatants[0].traveller!.weapons).toEqual([{ name: "", skill: 0, melee: true, damage: "3D-3" }]);
  });
});

describe("EncounterList", () => {
  afterEach(cleanup);
  it("offers only Delete where the system has no rules pack", () => {
    const encounter = { id: "1", name: "Paal", posture: "steady" as const, baseSeed: 1, engineVersion: "0.1", combatants: [] };
    render(<EncounterList encounters={[encounter]} canOpen={false} onDelete={async () => {}} />);
    expect(screen.queryByText("Open")).toBeNull();
    expect(screen.getByLabelText("Delete Paal")).toBeTruthy();
  });

  it("names the party's posture only where the rules have one", () => {
    const encounter = { id: "1", name: "Paal", posture: "steady" as const, baseSeed: 1, engineVersion: "0.1", combatants: [] };
    resetCrucible();
    enterCampaign("c1", "traveller");
    const list = inCampaign(<EncounterList encounters={[encounter]} canOpen onDelete={async () => {}} />);
    render(list);
    expect(screen.queryByText(/Steady/)).toBeNull();
    cleanup();
    resetCrucible();
    render(list);
    expect(screen.getByText(/Steady/)).toBeTruthy();
  });
});

describe("Setup's fight size", () => {
  beforeEach(async () => {
    resetCrucible();
    enterCampaign("c1");
    openNew();
    const goblin = { ...blankFighter("foes", "Goblin", []), source: "idea" as const, hp: 90, attacks: [{ name: "Scimitar", toHit: 4, damage: "1d6+2" }] };
    edit((draft) => ({ ...draft, combatants: [blankFighter("party", "Mira", []), goblin] }));
    render(<QueryClientProvider client={new QueryClient()}><Setup campaignId="c1" /></QueryClientProvider>);
    await screen.findByLabelText("Fight size");
  });
  afterEach(cleanup);

  it("counts again after every edit, and marks a stat line far from its CR", () => {
    const size = () => screen.getByLabelText("Fight size").textContent;
    expect(size()).toContain("Give Goblin a CR to count it.");
    fireEvent.click(screen.getByLabelText("Edit Goblin"));
    fireEvent.change(screen.getByLabelText("CR"), { target: { value: "1/4" } });
    expect(size()).toContain("Low · 50 of 50 XP");
    expect(screen.getByText(/HP 90 is far from SRD creatures of about CR 1\/4 \(5 to 33\)/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText("How many"), { target: { value: "3" } });
    expect(size()).toContain("Over budget · 150 of 100 XP");
    expect(size()).toContain("More than two foes for each character.");
    fireEvent.click(screen.getByText("Done"));
    expect(screen.getByLabelText("Edit Goblin").textContent).toContain("Check HP");
  });
});
