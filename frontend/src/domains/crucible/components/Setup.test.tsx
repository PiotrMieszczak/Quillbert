// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { edit, openNew, resetCrucible } from "../model/store";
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

describe("EncounterList", () => {
  afterEach(cleanup);
  it("offers only Delete where the system has no rules pack", () => {
    const encounter = { id: "1", name: "Paal", posture: "steady" as const, baseSeed: 1, engineVersion: "0.1", combatants: [] };
    render(<EncounterList encounters={[encounter]} onOpen={null} onDelete={async () => {}} />);
    expect(screen.queryByText("Open")).toBeNull();
    expect(screen.getByLabelText("Delete Paal")).toBeTruthy();
  });
});
