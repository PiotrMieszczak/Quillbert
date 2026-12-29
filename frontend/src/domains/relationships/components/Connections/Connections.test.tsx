// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { inCampaign } from "../../../../lib/inCampaign";
import { useDraftInbox } from "../../../cast";
import { useConnectionForms } from "../../model/form";
import type { RefType } from "../../model/types";
import { Connections } from "./Connections";

const api = vi.hoisted(() => ({ apiFetch: vi.fn() }));
vi.mock("../../../../lib/api", () => ({ apiFetch: api.apiFetch, ApiError: class extends Error {} }));

const person = (id: number, name: string, isPlayer = false) => ({ id, name, isPlayer, relationship: "neutral", role: null, level: null, location: null, tags: [], portraitUrl: null, playerProfile: null });
const quest = (id: number, title: string, extra: object = {}) => ({ id, title, status: "available", parentQuestId: null, stepsDone: 0, stepsTotal: 0, giverCharacterId: null, regionId: null, ...extra });
const VESPERA = { type: "character", id: 1 };
const MALREC = { type: "character", id: 2 };

let saved: object[] = [];
let refuse: string | null = null;
const sent = () => api.apiFetch.mock.calls.filter(([, init]) => init?.method).map(([path, init]) => [init.method, path, init.body && JSON.parse(init.body)]);

HTMLElement.prototype.showPopover = function () {
  this.style.display = "block";
};
// Newer Chrome returns a promise from this.
HTMLElement.prototype.scrollIntoView = (async () => {}) as unknown as typeof HTMLElement.prototype.scrollIntoView;

beforeEach(() => {
  useConnectionForms.setState({ forms: {} });
  useDraftInbox.setState({ show: null, unsaved: false });
  saved = [{ id: 9, source: VESPERA, target: MALREC, kind: "enemy", label: "rivals" }];
  refuse = null;
  api.apiFetch.mockReset();
  api.apiFetch.mockImplementation(async (path: string, init?: RequestInit) => {
    if (init?.method && refuse) throw new Error(refuse);
    if (init?.method === "DELETE") return { status: 204, data: null };
    if (init?.method) return { status: 200, data: { id: 9, source: VESPERA, target: MALREC, kind: "ally", label: null } };
    if (path.includes("/relationships")) return { status: 200, data: saved };
    if (path.includes("isPlayer=true")) return { status: 200, data: { items: [person(3, "Bram", true)], nextCursor: null } };
    if (path.includes("/characters")) return { status: 200, data: { items: [person(1, "Vespera Vale"), person(2, "Malrec Thorne")], nextCursor: null } };
    if (path.includes("/factions")) return { status: 200, data: [{ id: 1, name: "Pale Court", relationship: "enemy" }] };
    if (path.includes("/quests")) return { status: 200, data: [quest(1, "What Bites at Night", { giverCharacterId: 1 }), quest(2, "The Old Debt", { regionId: 1 })] };
    return { status: 200, data: [{ id: 1, parentRegionId: null, name: "Old Crypts", kind: "site", isNotable: false, tags: [] }] };
  });
});
afterEach(cleanup);

function show(type: RefType = "character", id = "1") {
  const submit = vi.fn((event) => event.preventDefault());
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      {inCampaign(
        <form onSubmit={submit}>
          <Connections campaignId="c1" type={type} id={id} />
        </form>,
      )}
    </QueryClientProvider>,
  );
  return submit;
}

describe("Connections", () => {
  it.each([
    ["1", "Malrec Thorne"],
    ["2", "Vespera Vale"],
  ])("shows the connection on both records' pages", async (id, other) => {
    show("character", id);
    const link = await screen.findByRole("link", { name: `${other} NPC · enemy · rivals` });
    expect(link.getAttribute("href")).toBe(`/c/c1/npcs/${id === "1" ? 2 : 1}`);
  });

  it("lists the quests a character gave and a place holds, without offering to change them", async () => {
    show();
    expect((await screen.findByRole("link", { name: /What Bites at Night/ })).getAttribute("href")).toBe("/c/c1/quests/1");
    expect(screen.getAllByRole("button", { name: /^Change the connection/ })).toHaveLength(1);
    cleanup();
    show("region");
    expect(await screen.findByRole("link", { name: "The Old Debt Quest · set here" })).toBeTruthy();
    expect(screen.queryByRole("link", { name: /What Bites/ })).toBeNull();
  });

  it("connects to any record not connected yet, and Enter saves only the connection", async () => {
    const submit = show();
    fireEvent.click(await screen.findByRole("button", { name: "+ Add" }));
    const form = screen.getByRole("group", { name: "New connection" });
    fireEvent.click(within(form).getByLabelText("With"));
    const names = within(screen.getByRole("listbox")).getAllByRole("option").map((option) => option.textContent);
    expect(names).toEqual(["Bram", "Pale Court", "What Bites at Night", "The Old Debt", "Old Crypts"]);
    fireEvent.click(screen.getByRole("option", { name: "Pale Court" }));
    fireEvent.change(within(form).getByLabelText("Kind"), { target: { value: "professional" } });
    const label = within(form).getByLabelText("In a few words");
    fireEvent.change(label, { target: { value: " pays them " } });
    fireEvent.keyDown(label, { key: "Enter" });
    await waitFor(() => expect(screen.queryByRole("group", { name: "New connection" })).toBeNull());
    expect(sent()).toEqual([["POST", "/campaigns/c1/relationships", { source: VESPERA, target: { type: "faction", id: 1 }, kind: "professional", label: "pays them" }]]);
    expect(submit).not.toHaveBeenCalled();
  });

  it("changes a connection only on Save, and keeps the form when that fails", async () => {
    show();
    fireEvent.click(await screen.findByRole("button", { name: "Change the connection with Malrec Thorne" }));
    const form = screen.getByRole("group", { name: "Connection with Malrec Thorne" });
    const save = within(form).getByRole("button", { name: "Save" }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    fireEvent.change(within(form).getByLabelText("Kind"), { target: { value: "ally" } });
    expect(sent()).toEqual([]);
    refuse = "offline";
    fireEvent.click(save);
    expect((await within(form).findByRole("alert")).textContent).toMatch(/try again/);
    refuse = null;
    fireEvent.click(save);
    await waitFor(() => expect(screen.queryByRole("group", { name: /Connection with/ })).toBeNull());
    expect(sent().at(-1)).toEqual(["PATCH", "/campaigns/c1/relationships/9", { kind: "ally", label: "rivals" }]);
  });

  it("removes a connection after a second press", async () => {
    show();
    fireEvent.click(await screen.findByRole("button", { name: "Change the connection with Malrec Thorne" }));
    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    expect(sent()).toEqual([]);
    saved = [];
    fireEvent.click(screen.getByRole("button", { name: "Yes, remove" }));
    await waitFor(() => expect(screen.queryByText("Malrec Thorne")).toBeNull());
    expect(sent()).toEqual([["DELETE", "/campaigns/c1/relationships/9", undefined]]);
  });

  it("keeps a half-typed form for each record", async () => {
    show();
    fireEvent.click(await screen.findByRole("button", { name: "+ Add" }));
    fireEvent.change(screen.getByLabelText("In a few words"), { target: { value: "owes" } });
    cleanup();
    show("faction");
    expect(await screen.findByText("Not connected to anyone or anything yet.")).toBeTruthy();
    cleanup();
    show();
    expect(((await screen.findByLabelText("In a few words")) as HTMLInputElement).value).toBe("owes");
  });
});
