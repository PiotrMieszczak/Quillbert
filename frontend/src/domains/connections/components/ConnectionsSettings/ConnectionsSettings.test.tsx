// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { connectionsKey, type CatalogEntry, type Connection } from "../../api/connections";
import { ConnectionsSettings } from "./ConnectionsSettings";

const api = vi.hoisted(() => ({ addConnection: vi.fn(), testConnection: vi.fn(), setTools: vi.fn(), setDescription: vi.fn(), setToken: vi.fn(), removeConnection: vi.fn() }));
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

  const saved: Connection = {
    id: 9,
    name: "Drinax table",
    url: "https://vtt.example.com/mcp",
    hasToken: true,
    tools: ["search"],
    campaignIds: [],
    consentedAt: "",
    catalogId: null,
    description: null,
  };

  it("shows Not reached as icon and word when a test fails, Connected when it works", async () => {
    const { ApiError } = await import("../../../../lib/api");
    api.testConnection.mockRejectedValueOnce(new ApiError(502, "timed out")).mockResolvedValueOnce([]);
    renderTab([saved]);
    expect(screen.getByText("Not tested")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Drinax table/ }));
    fireEvent.click(screen.getByRole("button", { name: "Test" }));
    expect(await screen.findByText("Not reached")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Test" }));
    expect(await screen.findByText("Connected")).toBeTruthy();
  });

  it("replaces the token without ever showing the saved one", async () => {
    api.setToken.mockResolvedValue({});
    renderTab([saved]);
    fireEvent.click(screen.getByRole("button", { name: /Drinax table/ }));
    fireEvent.click(screen.getByRole("button", { name: "Replace token" }));
    const field = screen.getByLabelText("New token") as HTMLInputElement;
    expect(field.value).toBe("");
    expect(field.type).toBe("password");
    fireEvent.change(field, { target: { value: " s3cret " } });
    fireEvent.click(screen.getByRole("button", { name: "Save token" }));
    await waitFor(() => expect(api.setToken).toHaveBeenCalledWith(9, "s3cret"));
  });

  it("asks Remove or Keep before deleting", async () => {
    api.removeConnection.mockResolvedValue(undefined);
    renderTab([saved]);
    fireEvent.click(screen.getByRole("button", { name: /Drinax table/ }));
    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    expect(api.removeConnection).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Keep" }));
    expect(screen.queryByRole("button", { name: "Keep" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    await waitFor(() => expect(api.removeConnection).toHaveBeenCalledWith(9));
  });
});
