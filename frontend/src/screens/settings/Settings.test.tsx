// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createMemoryRouter, RouterProvider, useParams } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { APP_VERSION as version } from "../../domains/version";
import { Settings } from "./Settings";
import { settingsTab } from "./tabs";

vi.mock("../../domains/profile", () => ({ ProfileForm: () => <p>profile form</p>, StyleGuideForm: () => <p>style</p> }));
vi.mock("../../domains/auth", () => ({ SecuritySettings: () => <p>security</p> }));
vi.mock("../../domains/campaign", () => ({ useCampaigns: () => ({ data: [] }) }));
vi.mock("../../lib/api", () => ({ apiFetch: () => Promise.reject(new Error("offline")) }));
vi.mock("../../domains/connections", () => ({ ConnectionsSettings: () => <p>connections</p> }));

afterEach(cleanup);

const Tab = () => <Settings tab={settingsTab(useParams().tab)!} back={{ path: "/c/3/npcs", label: "Blackmoor" }} />;
const router = (at: string) => createMemoryRouter([{ path: "/settings/:tab", element: <Tab /> }], { initialEntries: ["/c/3/npcs", at] });
let open: ReturnType<typeof router>;
const show = (at = "/settings/profile") => {
  open = router(at);
  render(
    <QueryClientProvider client={new QueryClient()}>
      <RouterProvider router={open} />
    </QueryClientProvider>,
  );
};
const address = () => open.state.location.pathname;
const selected = () => screen.getByRole("tab", { selected: true }).textContent;

describe("Settings", () => {
  it("shows the tab the address names, and the way back", () => {
    show("/settings/connections");
    expect(screen.getAllByRole("tab")).toHaveLength(6);
    expect(selected()).toBe("Connections");
    expect(screen.getByRole("link", { name: "← Blackmoor" }).getAttribute("href")).toBe("/c/3/npcs");
  });

  it("shows the running version, also when the server can't be asked", () => {
    show();
    expect(screen.getByText(`v${version}`)).toBeTruthy();
  });

  it("moves between tabs with the arrow, Home and End keys", () => {
    show();
    const tablist = screen.getByRole("tablist");
    fireEvent.keyDown(tablist, { key: "ArrowLeft" });
    expect(selected()).toBe("Your data");
    expect(document.activeElement?.textContent).toBe("Your data");
    fireEvent.keyDown(tablist, { key: "ArrowRight" });
    expect(selected()).toBe("Profile");
    fireEvent.keyDown(tablist, { key: "End" });
    expect(selected()).toBe("Your data");
    fireEvent.keyDown(tablist, { key: "Home" });
    expect(selected()).toBe("Profile");
  });

  it("switches tab on click and keeps one tab in the tab order", () => {
    show();
    fireEvent.click(screen.getByRole("tab", { name: "Appearance" }));
    expect(address()).toBe("/settings/appearance");
    const focusable = screen.getAllByRole("tab").filter((tab) => tab.tabIndex === 0);
    expect(focusable.map((tab) => tab.textContent)).toEqual(["Appearance"]);
    expect(screen.getByRole("tabpanel").getAttribute("aria-labelledby")).toBe("settings-tab-appearance");
  });
});
