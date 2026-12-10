// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ThemeToggle } from "../../ui/components";
import { AppearanceSettings } from "./AppearanceSettings";

// The device prefers light. Set before the theme module loads, which reads it.
const listeners: ((event: { matches: boolean }) => void)[] = [];
window.matchMedia = vi.fn((query: string) => ({
  matches: query.includes("light"),
  addEventListener: (_: string, fn: (event: { matches: boolean }) => void) => listeners.push(fn),
  removeEventListener: () => {},
})) as unknown as typeof window.matchMedia;

const theme = await import("../../lib/theme");

beforeEach(() => {
  localStorage.clear();
  theme.useThemeStore.setState({ choice: "dark", deviceLight: true, reduceMotion: false });
});
afterEach(cleanup);

const html = document.documentElement;
theme.initTheme();

const toggleLabel = () => screen.getByRole("button", { name: /Switch to/ }).getAttribute("aria-label");

describe("Appearance", () => {
  it("keeps Settings and the header toggle in step, both ways", () => {
    render(
      <>
        <ThemeToggle />
        <AppearanceSettings />
      </>,
    );
    fireEvent.click(screen.getByRole("radio", { name: "Light" }));
    expect(html.dataset.theme).toBe("light");
    expect(toggleLabel()).toBe("Switch to dark theme");
    expect(localStorage.getItem("rf-theme")).toBe("light");

    fireEvent.click(screen.getByRole("button", { name: /Switch to/ }));
    expect(html.dataset.theme).toBeUndefined();
    expect(screen.getByRole("radio", { name: "Dark" }).getAttribute("aria-checked")).toBe("true");
  });

  it("follows the device live with Match device", () => {
    render(<AppearanceSettings />);
    fireEvent.click(screen.getByRole("radio", { name: "Match device" }));
    expect(html.dataset.theme).toBe("light");
    listeners.forEach((fn) => fn({ matches: false }));
    expect(html.dataset.theme).toBeUndefined();
    expect(localStorage.getItem("rf-theme")).toBe("system");
  });

  it("sets and clears reduce motion on this device", () => {
    render(<AppearanceSettings />);
    const toggle = screen.getByRole("switch", { name: "Reduce motion" });
    fireEvent.click(toggle);
    expect(html.dataset.motion).toBe("reduce");
    expect(localStorage.getItem("rf-motion")).toBe("reduce");
    fireEvent.click(toggle);
    expect(html.dataset.motion).toBeUndefined();
    expect(localStorage.getItem("rf-motion")).toBeNull();
  });
});
