// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Settings } from "./Settings";

vi.mock("../../domains/profile", () => ({ ProfileForm: () => <p>profile form</p>, StyleGuideForm: () => <p>style</p> }));
vi.mock("../../domains/auth", () => ({ SecuritySettings: () => <p>security</p> }));
vi.mock("../../domains/campaign", () => ({ useCampaigns: () => ({ data: [] }) }));
vi.mock("../../domains/connections", () => ({ ConnectionsSettings: () => <p>connections</p> }));

afterEach(() => {
  cleanup();
  window.history.replaceState(null, "", "/");
});

const open = () => render(<Settings backLabel="Campaigns" onBack={vi.fn()} />);
const selected = () => screen.getByRole("tab", { selected: true }).textContent;

describe("Settings", () => {
  it("opens on Profile and writes the tab to the URL", () => {
    open();
    expect(screen.getAllByRole("tab")).toHaveLength(6);
    expect(selected()).toBe("Profile");
    expect(window.location.hash).toBe("#profile");
  });

  it("lands on the tab the URL names", () => {
    window.history.replaceState(null, "", "/#connections");
    open();
    expect(selected()).toBe("Connections");
  });

  it("moves between tabs with the arrow, Home and End keys", () => {
    open();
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
    open();
    fireEvent.click(screen.getByRole("tab", { name: "Appearance" }));
    expect(window.location.hash).toBe("#appearance");
    const focusable = screen.getAllByRole("tab").filter((tab) => tab.tabIndex === 0);
    expect(focusable.map((tab) => tab.textContent)).toEqual(["Appearance"]);
    expect(screen.getByRole("tabpanel").getAttribute("aria-labelledby")).toBe("settings-tab-appearance");
  });
});
