// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import pkg from "../../../../package.json";
import { isNewer } from "../../../lib/version";
import { VersionLabel } from "./VersionLabel";

const apiFetch = vi.hoisted(() => vi.fn());
vi.mock("../../../lib/api", () => ({ apiFetch }));

afterEach(cleanup);

const show = async (server: () => Promise<unknown>) => {
  apiFetch.mockReset().mockImplementation(server);
  const client = new QueryClient();
  render(
    <QueryClientProvider client={client}>
      <VersionLabel />
    </QueryClientProvider>,
  );
  await waitFor(() => expect(client.isFetching()).toBe(0));
};
const says = (version: string) => () => Promise.resolve({ status: 200, data: { version } });

describe("VersionLabel", () => {
  it("shows package.json's version while the server runs the same one", async () => {
    await show(says(pkg.version));
    expect(screen.getByText(`v${pkg.version}`)).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("offers a reload once the server is newer", async () => {
    await show(says("999.0.0"));
    expect(await screen.findByRole("button", { name: "Reload for v999.0.0" })).toBeTruthy();
  });

  it("shows only the version when the check fails or the server is older", async () => {
    await show(() => Promise.reject(new Error("offline")));
    expect(screen.getByText(`v${pkg.version}`)).toBeTruthy();
    cleanup();
    await show(says("0.0.1"));
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("compares versions as numbers", () => {
    expect(isNewer("1.10.0", "1.9.3")).toBe(true);
    expect(isNewer("1.9.3", "1.10.0")).toBe(false);
    expect(isNewer("1.9.3", "1.9.3")).toBe(false);
    expect(isNewer("dev", "1.9.3")).toBe(false);
  });
});
