// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Campaign } from "../../domains/campaign";
import { Quests } from "./Quests";

const api = vi.hoisted(() => ({ apiFetch: vi.fn() }));

vi.mock("../../lib/api", () => ({ apiFetch: api.apiFetch, ApiError: class extends Error {} }));
vi.mock("../../domains/cast", () => ({
  useCharacters: () => ({ data: [{ id: "7", name: "Brother Cael" }] }),
}));
vi.mock("../../domains/regions", () => ({
  useRegions: () => ({ data: [{ id: "4", name: "Temple of Ash", parentId: "3" }, { id: "3", name: "The Old Quarter", parentId: null }] }),
}));

const dto = (id: number, title: string, status: string, extra: object = {}) => ({
  id,
  parentQuestId: null,
  title,
  status,
  summary: null,
  description: null,
  reward: null,
  notes: null,
  stepsDone: 0,
  stepsTotal: 0,
  giverCharacterId: null,
  ...extra,
});

const QUESTS = [
  dto(1, "The Ledger of Ash", "inprogress", { stepsDone: 2, stepsTotal: 5 }),
  dto(2, "Bribe the archivist", "inprogress", { parentQuestId: 1 }),
  dto(3, "The drowned bell", "inactive"),
];

afterEach(() => {
  cleanup();
  api.apiFetch.mockReset();
});

const show = () => {
  api.apiFetch.mockImplementation(async (_path: string, init?: RequestInit) =>
    init?.method === "PATCH" ? { status: 200, data: { ...QUESTS[0], ...JSON.parse(String(init.body)) } } : { status: 200, data: QUESTS },
  );
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Quests campaign={{ id: "c1" } as Campaign} />
    </QueryClientProvider>,
  );
};

describe("Quest Log", () => {
  it("lists the open tab's quests with counts and opens the first beside them", async () => {
    show();
    const list = await screen.findByRole("list", { name: "Quests" });
    expect(within(list).getAllByRole("listitem")).toHaveLength(2);
    expect(within(list).getByText("Subquest of The Ledger of Ash")).toBeTruthy();
    expect(screen.getByRole("tab", { name: /^Inactive/ }).textContent).toBe("Inactive1");
    expect(screen.getByRole("region", { name: "The Ledger of Ash" })).toBeTruthy();
  });

  it("adds a step with one tap and saves it at once", async () => {
    show();
    const list = await screen.findByRole("list", { name: "Quests" });
    fireEvent.click(within(list).getByRole("button", { name: "Add a step to The Ledger of Ash" }));
    await waitFor(() =>
      expect(api.apiFetch).toHaveBeenCalledWith("/campaigns/c1/quests/1", expect.objectContaining({ method: "PATCH", body: JSON.stringify({ stepsDone: 3 }) })),
    );
  });

  it("offers Reactivate on an inactive quest", async () => {
    show();
    fireEvent.click(await screen.findByRole("tab", { name: /^Inactive/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Reactivate" }));
    await waitFor(() =>
      expect(api.apiFetch).toHaveBeenCalledWith("/campaigns/c1/quests/3", expect.objectContaining({ body: JSON.stringify({ status: "inprogress" }) })),
    );
  });

  it("keeps unsaved writing when another quest is clicked", async () => {
    show();
    const pane = await screen.findByRole("region", { name: "The Ledger of Ash" });
    fireEvent.change(within(pane).getByLabelText("Reward"), { target: { value: "200 gp" } });
    fireEvent.click(within(screen.getByRole("list", { name: "Quests" })).getByText("Bribe the archivist"));
    expect(screen.getByRole("status").textContent).toBe("Save or discard the open quest first.");
    expect((within(pane).getByLabelText("Reward") as HTMLInputElement).value).toBe("200 gp");
  });

  it("won't step the open quest from the list over its unsaved writing", async () => {
    show();
    const pane = await screen.findByRole("region", { name: "The Ledger of Ash" });
    fireEvent.change(within(pane).getByLabelText("Reward"), { target: { value: "200 gp" } });
    fireEvent.click(within(screen.getByRole("list", { name: "Quests" })).getByRole("button", { name: "Add a step to The Ledger of Ash" }));
    expect(screen.getByRole("status").textContent).toMatch(/Save or discard the open quest first/);
    expect(api.apiFetch).not.toHaveBeenCalledWith("/campaigns/c1/quests/1", expect.objectContaining({ method: "PATCH" }));
  });

  it("keeps the steps done while the total is retyped, and trims them on blur", async () => {
    show();
    const pane = await screen.findByRole("region", { name: "The Ledger of Ash" });
    const total = within(pane).getByLabelText("Steps");
    fireEvent.change(total, { target: { value: "1" } });
    fireEvent.change(total, { target: { value: "15" } });
    fireEvent.blur(total);
    expect(within(pane).getAllByRole("img", { name: "2 of 15 steps" }).length).toBeGreaterThan(0);
    fireEvent.change(total, { target: { value: "1" } });
    fireEvent.blur(total);
    expect(within(pane).getAllByRole("img", { name: "1 of 1 steps" }).length).toBeGreaterThan(0);
  });
});
