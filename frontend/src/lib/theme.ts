import { create } from "zustand";

/** Theme and motion live on this device only, in localStorage. index.html applies both
 *  before first paint with the same keys and rules, so keep the two in step. */
export type ThemeChoice = "dark" | "light" | "system";

const THEME_KEY = "rf-theme";
const MOTION_KEY = "rf-motion";
const LIGHT_QUERY = "(prefers-color-scheme: light)";

function read(key: string) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // Storage blocked: the choice still applies for this visit.
  }
}

// jsdom and very old browsers have no matchMedia: treat the device as dark.
const media = () => (typeof window !== "undefined" && typeof window.matchMedia === "function" ? window.matchMedia(LIGHT_QUERY) : null);
const deviceLight = () => media()?.matches ?? false;

function savedChoice(): ThemeChoice {
  const saved = read(THEME_KEY);
  return saved === "light" || saved === "system" ? saved : "dark";
}

type ThemeStore = {
  choice: ThemeChoice;
  /** What the device prefers; only matters for `system`. */
  deviceLight: boolean;
  reduceMotion: boolean;
};

export const useThemeStore = create<ThemeStore>(() => ({
  choice: savedChoice(),
  deviceLight: deviceLight(),
  reduceMotion: read(MOTION_KEY) === "reduce",
}));

const resolve = ({ choice, deviceLight }: ThemeStore) => (choice === "system" ? (deviceLight ? "light" : "dark") : choice);

function apply(state: ThemeStore) {
  const root = document.documentElement;
  if (resolve(state) === "light") root.dataset.theme = "light";
  else delete root.dataset.theme;
  if (state.reduceMotion) root.dataset.motion = "reduce";
  else delete root.dataset.motion;
}

export function setThemeChoice(choice: ThemeChoice) {
  write(THEME_KEY, choice);
  useThemeStore.setState({ choice });
}

export function setReduceMotion(reduce: boolean) {
  write(MOTION_KEY, reduce ? "reduce" : null);
  useThemeStore.setState({ reduceMotion: reduce });
}

/** Call once at startup: keeps <html> in step with the store and follows the device's
 *  theme live while the choice is `system`. */
export function initTheme() {
  apply(useThemeStore.getState());
  useThemeStore.subscribe(apply);
  media()?.addEventListener("change", (event) => useThemeStore.setState({ deviceLight: event.matches }));
}

/** The choice, what it resolves to now, and the setter. Every caller shares one store, so
 *  the header toggle and Settings never disagree. */
export function useTheme() {
  const choice = useThemeStore((state) => state.choice);
  const resolved = useThemeStore(resolve);
  return { choice, resolved, setChoice: setThemeChoice } as const;
}

export function useReduceMotion() {
  return [useThemeStore((state) => state.reduceMotion), setReduceMotion] as const;
}

