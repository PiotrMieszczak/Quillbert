// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { connectionsKey, type CatalogEntry, type Connection } from "../../api/connections";
import { ConnectionsSettings } from "./ConnectionsSettings";

const api = vi.hoisted(() => ({ addConnection: vi.fn(), testConnection: vi.fn(), setTools: vi.fn(), setDescription: vi.fn() }));
vi.mock("../../api/connections", async (original) => ({ ...(await original<typeof import("../../api/connections")>()), ...api }));

const OBSIDIAN: CatalogEntry = {
  id: "obsidian",
  name: "Obsidian",
  category: "notes",
  connect: "server",
  url: null,
  allowedTools: ["obsidian_search_notes", "obsidian_get_note"],
  description: "Your vault, in our words.",
  setupHelp: "Run the server.",
};
const NOTION: CatalogEntry = { ...OBSIDIAN, id: "notion", name: "Notion", connect: "signin", allowedTools: [], description: "Notion pages." };

afterEach(() => {
  cleanup();
  Object.values(api).forEach((fn) => fn.mockReset());
});

const renderTab = (connections: Connection[] = []) => {
  const client = new QueryClient();
  client.setQueryData(["mcp-catalog"], [NOTION, OBSIDIAN]);
  client.setQueryData(connectionsKey, connections);
  render(
    <QueryClientProvider client={client}>
      <ConnectionsSettings campaigns={[{ id: "c1", name: "Ashfall" }]} />
    </QueryClientProvider>,
  );
};

describe("ConnectionsSettings", () => {
  it("shows the catalog's own description and offers only server apps for now", () => {
    renderTab();
    expect(screen.getByText("Your vault, in our words.")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Soon" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("keeps Connect disabled until consent, then pre-ticks the allowlisted read tools", async () => {
    api.addConnection.mockResolvedValue({ id: 7 });
    api.testConnection.mockResolvedValue([
      { name: "obsidian_search_notes", description: "server text", readOnly: true, queryArg: "query" },
      { name: "obsidian_write_note", description: "server text", readOnly: false, queryArg: null },
    ]);
    api.setTools.mockResolvedValue({});
    renderTab();
    fireEvent.click(screen.getByRole("button", { name: "Set up" }));
    fireEvent.change(screen.getByLabelText("Server address"), { target: { value: "https://notes.example.com/mcp" } });
    const connect = screen.getByRole("button", { name: "Test and connect" }) as HTMLButtonElement;
    expect(connect.disabled).toBe(true);
    fireEvent.click(screen.getByLabelText(/questions are sent/));
    expect(connect.disabled).toBe(false);
    fireEvent.click(connect);
    expect((await screen.findByRole("status")).textContent).toMatch(/1 read tools ticked/);
    expect(api.addConnection).toHaveBeenCalledWith(expect.objectContaining({ catalogId: "obsidian", consent: true }));
    expect(api.setTools).toHaveBeenCalledWith(7, ["obsidian_search_notes"]);
  });

  it("keeps adding past three connections and saves what a source holds", async () => {
    const one = (id: number): Connection => ({
      id,
      name: `S${id}`,
      url: "https://x.example.com/mcp",
      hasToken: false,
      tools: [],
      campaignIds: [],
      consentedAt: "",
      catalogId: null,
      description: null,
    });
    renderTab([one(1), one(2), one(3), one(4)]);
    expect(screen.getByText("4 connected")).toBeTruthy();
    for (const button of screen.getAllByRole("button", { name: "Set up" })) expect((button as HTMLButtonElement).disabled).toBe(false);

    fireEvent.click(screen.getByRole("button", { name: /S1/ }));
    fireEvent.change(screen.getByLabelText("What's in it"), { target: { value: "  NPCs and places " } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(api.setDescription).toHaveBeenCalledWith(1, "NPCs and places"));
  });
});
