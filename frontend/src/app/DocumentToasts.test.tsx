// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearToasts, ToastStack } from "../ui/components";
import { DocumentToasts } from "./DocumentToasts";

type Row = { id: string; status: string; name?: string; meta?: string };
let client: QueryClient;
const read = (rows: Row[]) =>
  act(async () => {
    client.setQueryData(["documents", "c1"], rows.map((row) => ({ name: `${row.id}.pdf`, kind: "PDF", pages: 1, meta: "", progress: 0, systems: [], ...row })));
    await vi.advanceTimersByTimeAsync(20);
  });
const show = (quiet = false, onView = vi.fn()) => {
  render(
    <QueryClientProvider client={client}>
      <DocumentToasts campaignId="c1" quiet={quiet} onView={onView} />
      <ToastStack />
    </QueryClientProvider>,
  );
  return onView;
};

beforeEach(() => {
  vi.useFakeTimers();
  client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } });
  client.setQueryData(["documents", "c1"], []);
});
afterEach(() => {
  cleanup();
  clearToasts();
  client.clear();
  vi.useRealTimers();
});

describe("DocumentToasts", () => {
  it("says a document is ready, opens it on View, and leaves", async () => {
    const onView = show();
    await read([{ id: "a", status: "Processing" }]);
    await read([{ id: "a", status: "Indexed" }]);
    expect(screen.getByRole("status").textContent).toContain("a.pdf is ready");
    fireEvent.click(screen.getByRole("button", { name: "View" }));
    expect(onView).toHaveBeenCalledWith("a");
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("dismisses success after 6s but not while hovered; a failure stays", async () => {
    show();
    await read([{ id: "a", status: "Processing" }, { id: "b", status: "Processing" }]);
    await read([{ id: "a", status: "Indexed" }, { id: "b", status: "Failed", meta: "Encrypted." }]);
    fireEvent.mouseEnter(screen.getByRole("status"));
    await act(() => vi.advanceTimersByTimeAsync(10_000));
    expect(screen.getByText("a.pdf is ready")).toBeTruthy();
    fireEvent.mouseLeave(screen.getByRole("status"));
    await act(() => vi.advanceTimersByTimeAsync(6_100));
    expect(screen.queryByText("a.pdf is ready")).toBeNull();
    expect(screen.getByRole("alert").textContent).toContain("Encrypted.");
    fireEvent.keyDown(screen.getByRole("alert"), { key: "Escape" });
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("merges documents that finish within 2s, never a failure into a success", async () => {
    show();
    const rows = ["a", "b", "c"].map((id) => ({ id, status: "Processing" }));
    await read(rows);
    await read([{ id: "a", status: "Indexed" }, rows[1], rows[2]]);
    await act(() => vi.advanceTimersByTimeAsync(1_000));
    await read([{ id: "a", status: "Indexed" }, { id: "b", status: "Indexed" }, { id: "c", status: "Failed", meta: "Broken." }]);
    expect(screen.getAllByRole("status")).toHaveLength(1);
    expect(screen.getByText("2 documents are ready")).toBeTruthy();
    expect(screen.getByRole("alert").textContent).toContain("c.pdf");
  });

  it("stays silent for what was already finished and while Documents is open", async () => {
    show(true);
    await read([{ id: "a", status: "Processing" }]);
    await read([{ id: "a", status: "Indexed" }]);
    expect(screen.queryByRole("status")).toBeNull();
  });
});
