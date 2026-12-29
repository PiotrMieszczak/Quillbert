// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { createMemoryRouter, RouterProvider, useParams } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetChecks } from "../../domains/adventure";
import type { Campaign } from "../../domains/campaign";
import { Adventures } from "./Adventures";

vi.mock("../../lib/supabase", () => ({ supabase: { auth: { getSession: async () => ({ data: { session: null } }) } } }));

const said = (text: string, page: number) => ({ text, pageFrom: page, pageTo: page, heading: null });
const review = {
  documentId: 7,
  filename: "Bell.pdf",
  meta: "20 pages · 1 unreadable",
  scenes: [
    { title: "The village", at: said("Rain falls on the village.", 1) },
    { title: "The crypt", at: said("The door is locked.", 2) },
  ],
  hooks: [{ title: "The bell", kind: "social", draw: "It rings at night.", missing: "a reward", quote: said("Who rings it?", 1) }],
  holes: [
    { kind: "one_way", problem: "Only the abbot has the key.", quotes: [said("The abbot has the only key.", 2)], idea: "Leave a second key in the well.", scene: 1 },
    { kind: "timing", problem: "The tide comes twice.", quotes: [said("At dusk the tide returns.", 3)], idea: null, scene: null },
  ],
  endings: [{ title: "The bell is silent", quote: said("The bell cracks.", 4) }],
  ideas: ["A scholar owes the party a favour."],
};
const file = { id: 7, title: "Bell.pdf", filename: "Bell.pdf", kind: "PDF", system: null, status: "indexed", pageCount: 20, meta: "20 pages", progress: null, error: null };
let answer: unknown;
const asked = vi.fn();

function open(at: string) {
  const Page = () => {
    const { part, recordId } = useParams();
    return <Adventures campaign={{ id: "3", name: "Blackmoor" } as Campaign} record={recordId ?? null} checking={part === "check"} />;
  };
  const router = createMemoryRouter([{ path: "/c/:campaignId/:view/:part?/:recordId?", element: <Page /> }], { initialEntries: [at] });
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return router;
}

beforeEach(() => {
  resetChecks();
  asked.mockReset();
  answer = review;
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    const reviewing = String(url).endsWith("/review");
    if (reviewing) asked(String(url), JSON.parse(String(init?.body)));
    const body = reviewing ? answer : String(url).includes("/campaigns/3/documents") ? [file] : [];
    return new Response(`  ${JSON.stringify(body)}`, { status: 200, headers: { "Content-Type": "application/json" } });
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const check = async () => fireEvent.click(await screen.findByRole("button", { name: "Check for plot holes" }));

describe("Adventures", () => {
  it("lists the uploaded files to pick from", async () => {
    open("/c/3/adventures");
    expect((await screen.findByRole("link", { name: /Bell\.pdf/ })).getAttribute("href")).toBe("/c/3/adventures/check/7");
  });

  it("says when the file of an address is gone", async () => {
    open("/c/3/adventures/check/99");
    expect(await screen.findByText(/This file is not in this campaign/)).toBeTruthy();
  });

  it("opens the scene of the worst hole, and shows the holes of no scene", async () => {
    open("/c/3/adventures/check/7");
    await check();
    expect(await screen.findByText("2 plot holes found")).toBeTruthy();
    expect(asked).toHaveBeenCalledWith(expect.stringContaining("/campaigns/3/documents/7/review"), { pageFrom: null, pageTo: null });
    const scene = within(screen.getByRole("region", { name: "The crypt" }));
    expect(scene.getByText("“The abbot has the only key.”")).toBeTruthy();
    expect(scene.getByText("Leave a second key in the well.")).toBeTruthy();
    expect(within(screen.getByRole("region", { name: "Plot holes in the whole story" })).getByText("The tide comes twice.")).toBeTruthy();
    expect(screen.getByText(/20 pages read\. 1 page could not be read/)).toBeTruthy();
  });

  it("opens what is clicked and keeps it in the address", async () => {
    const router = open("/c/3/adventures/check/7");
    await check();
    fireEvent.click(await screen.findByRole("button", { name: /The village/ }));
    expect(router.state.location.search).toBe("?finding=scene-1");
    expect(screen.getByText("No plot holes found in this scene.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /The bell ?Missing/ }));
    expect(router.state.location.search).toBe("?finding=hook-1");
    expect(screen.getByText("“Who rings it?”")).toBeTruthy();
  });

  it("lists the holes when no scenes were found", async () => {
    answer = { ...review, scenes: [], holes: review.holes.map((hole) => ({ ...hole, scene: null })) };
    open("/c/3/adventures/check/7");
    await check();
    expect(within(await screen.findByRole("region", { name: "Plot holes" })).getAllByRole("group")).toHaveLength(2);
  });

  it("sends the chosen pages, and refuses pages the file does not have", async () => {
    open("/c/3/adventures/check/7");
    fireEvent.click(await screen.findByLabelText("Only some pages"));
    fireEvent.change(screen.getByLabelText("to"), { target: { value: "99" } });
    expect(screen.getByRole("alert").textContent).toBe("This file has pages 1 to 20.");
    expect((screen.getByRole("button", { name: "Check for plot holes" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("to"), { target: { value: "5" } });
    await check();
    await screen.findByText("2 plot holes found");
    expect(asked).toHaveBeenCalledWith(expect.anything(), { pageFrom: 1, pageTo: 5 });
  });

  it("offers another try when the answer turns out to be a failure", async () => {
    answer = { error: "The model did not answer." };
    open("/c/3/adventures/check/7");
    await check();
    expect((await screen.findByRole("alert")).textContent).toContain("The model did not answer.");
    answer = review;
    fireEvent.click(screen.getByRole("button", { name: "Check again" }));
    expect(await screen.findByText("2 plot holes found")).toBeTruthy();
  });
});
