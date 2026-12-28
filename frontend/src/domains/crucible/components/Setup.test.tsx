// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { edit, enterCampaign, openNew, resetCrucible, useCrucible } from "../model/store";
import { blankFighter } from "../model/types";
import { EncounterList } from "./EncounterList";
import { Setup } from "./Setup";

const member = { isPlayer: true, level: null, role: "" };
vi.mock("../api/crucible", () => ({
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
    render(<EncounterList encounters={[encounter]} onOpen={null} onDelete={async () => {}} />);
    expect(screen.queryByText("Open")).toBeNull();
    expect(screen.getByLabelText("Delete Paal")).toBeTruthy();
  });

  it("names the party's posture only where the rules have one", () => {
    const encounter = { id: "1", name: "Paal", posture: "steady" as const, baseSeed: 1, engineVersion: "0.1", combatants: [] };
    resetCrucible();
    enterCampaign("c1", "traveller");
    const list = <EncounterList encounters={[encounter]} onOpen={() => {}} onDelete={async () => {}} />;
    render(list);
    expect(screen.queryByText(/Steady/)).toBeNull();
    cleanup();
    resetCrucible();
    render(list);
    expect(screen.getByText(/Steady/)).toBeTruthy();
  });
});
