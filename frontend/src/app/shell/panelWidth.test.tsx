// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PanelResizer } from "./PanelResizer";
import { clampPanelWidth, savedPanelWidth, widePanelWidth } from "./panelWidth";
import { setPanelSizeFromChat, useShellStore } from "./store";

beforeEach(() => {
  localStorage.clear();
  useShellStore.setState({ mob: false, viewport: 1440, chosenWidth: 400 });
});
afterEach(cleanup);

describe("panel width", () => {
  it("stays between 360px and what leaves the main area 480px", () => {
    expect(clampPanelWidth(100, 1440)).toBe(360);
    expect(clampPanelWidth(2000, 1440)).toBe(1440 - 76 - 480);
    // A narrow desktop window: the main area wins.
    expect(clampPanelWidth(400, 910)).toBe(354);
  });

  it("is 45% of the window when wide, at most 720px", () => {
    expect(widePanelWidth(1440)).toBe(648);
    expect(widePanelWidth(2560)).toBe(720);
  });

  it("is remembered, and a broken saved value falls back to normal", () => {
    useShellStore.getState().setPanelWidth(512);
    expect(savedPanelWidth()).toBe(512);
    localStorage.setItem("qb-panel-width", "wide");
    expect(savedPanelWidth()).toBe(400);
  });

  it("shrinks with the window without forgetting the chosen width", () => {
    render(<PanelResizer onDragging={() => {}} />);
    useShellStore.getState().setPanelWidth(700);
    const handle = () => screen.getByRole("separator", { name: "Resize Quillbert" }).getAttribute("aria-valuenow");
    useShellStore.setState({ viewport: 1000 });
    return vi.waitFor(() => expect(handle()).toBe("444")).then(() => {
      useShellStore.setState({ viewport: 1440 });
      return vi.waitFor(() => expect(handle()).toBe("700"));
    });
  });

  it("moves 24px per arrow key and resets on double-click", () => {
    render(<PanelResizer onDragging={() => {}} />);
    const handle = screen.getByRole("separator");
    fireEvent.keyDown(handle, { key: "ArrowLeft" });
    expect(useShellStore.getState().chosenWidth).toBe(424);
    fireEvent.keyDown(handle, { key: "ArrowRight" });
    fireEvent.keyDown(handle, { key: "ArrowRight" });
    expect(useShellStore.getState().chosenWidth).toBe(376);
    fireEvent.doubleClick(handle);
    expect(useShellStore.getState().chosenWidth).toBe(400);
  });

  it("switches from the chat, and says why when it can't", () => {
    expect(setPanelSizeFromChat({ size: "wide" }).failed).toBe(false);
    expect(useShellStore.getState().chosenWidth).toBe(648);
    expect(setPanelSizeFromChat({ size: "huge" }).failed).toBe(true);
    useShellStore.setState({ mob: true });
    expect(setPanelSizeFromChat({ size: "normal" }).failed).toBe(true);
    expect(useShellStore.getState().chosenWidth).toBe(648);
  });
});
