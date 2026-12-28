import { useEffect } from "react";
import { create } from "zustand";
import { clampPanelWidth, PANEL_DEFAULT, savedPanelWidth, savePanelWidth, widePanelWidth } from "./panelWidth";

const MOBILE_QUERY = "(max-width: 900px)";

function isMobileViewport() {
  return typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia(MOBILE_QUERY).matches;
}

type ShellStore = {
  mob: boolean;
  panelOpen: boolean;
  /** The window's width; the panel is clamped to what it leaves room for. */
  viewport: number;
  /** The width the GM chose. A smaller window shows less of it but does not forget it. */
  chosenWidth: number;
  openPanel: () => void;
  closePanel: () => void;
  setPanelWidth: (width: number) => void;
  setPanelSize: (size: "normal" | "wide") => void;
  applyLayoutMode: (mob: boolean) => void;
};

export const useShellStore = create<ShellStore>((set, get) => {
  const mob = isMobileViewport();
  const setPanelWidth = (width: number) => {
    const chosenWidth = clampPanelWidth(width, get().viewport);
    savePanelWidth(chosenWidth);
    set({ chosenWidth });
  };
  return {
    mob,
    panelOpen: !mob,
    viewport: typeof window === "undefined" ? 1440 : window.innerWidth,
    chosenWidth: savedPanelWidth(),
    openPanel: () => set({ panelOpen: true }),
    closePanel: () => set({ panelOpen: false }),
    setPanelWidth,
    setPanelSize: (size) => setPanelWidth(size === "wide" ? widePanelWidth(get().viewport) : PANEL_DEFAULT),
    applyLayoutMode: (nextMob) => set({ mob: nextMob, panelOpen: !nextMob }),
  };
});

/** The desktop panel's width on screen, and whether it is wider than normal. */
export function usePanelWidth() {
  const width = useShellStore((state) => clampPanelWidth(state.chosenWidth, state.viewport));
  /** Too narrow a window has no wider size to offer. */
  const canWiden = useShellStore((state) => widePanelWidth(state.viewport) > PANEL_DEFAULT);
  return { width, wide: width > PANEL_DEFAULT, canWiden };
}

/** Quillbert's `set_panel_width` tool (ADR-0037): the same switch as the header button. */
export function setPanelSizeFromChat(args: unknown): { text: string; failed: boolean } {
  const size = (args as { size?: unknown } | null)?.size;
  if (size !== "normal" && size !== "wide") return { text: "Quillbert asked for a chat width this app doesn’t have.", failed: true };
  const { mob, viewport, setPanelSize } = useShellStore.getState();
  if (mob) return { text: "On a phone the chat always fills the screen’s width.", failed: true };
  if (size === "wide" && widePanelWidth(viewport) <= PANEL_DEFAULT) return { text: "This window has no room for a wider chat.", failed: true };
  setPanelSize(size);
  return { text: size === "wide" ? "Made the chat wider." : "Set the chat back to its normal width.", failed: false };
}

/** Tracks the window: its width, and the 900px behaviour switch. Crossing the breakpoint
 *  resets the panel to its default: open on desktop, closed on mobile. */
export function useLayoutMode() {
  const applyLayoutMode = useShellStore((state) => state.applyLayoutMode);

  useEffect(() => {
    const media = window.matchMedia(MOBILE_QUERY);
    const apply = () => applyLayoutMode(media.matches);
    const measure = () => useShellStore.setState({ viewport: window.innerWidth });
    apply();
    measure();
    media.addEventListener("change", apply);
    window.addEventListener("resize", measure);
    return () => {
      media.removeEventListener("change", apply);
      window.removeEventListener("resize", measure);
    };
  }, [applyLayoutMode]);
}
