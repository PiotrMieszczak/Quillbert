/** Widths of the desktop Quillbert panel in px (docs/design/reference.md → Layout). */
export const PANEL_DEFAULT = 400;
export const PANEL_MIN = 360;
/** One arrow-key press on the resize handle. */
export const PANEL_STEP = 24;
/** The main area never gets narrower than this; `--rail-column` sits beside it. */
const MAIN_MIN = 480;
const RAIL_COLUMN = 76;
const WIDE_SHARE = 0.45;
const WIDE_MAX = 720;

const KEY = "qb-panel-width";

export const maxPanelWidth = (viewport: number) => viewport - RAIL_COLUMN - MAIN_MIN;

/** A width the window has room for. In a very narrow desktop window the main area wins over PANEL_MIN. */
export const clampPanelWidth = (width: number, viewport: number) =>
  Math.min(Math.max(Math.round(width), PANEL_MIN), maxPanelWidth(viewport));

/** What the header's wide button switches to. */
export const widePanelWidth = (viewport: number) => clampPanelWidth(Math.min(viewport * WIDE_SHARE, WIDE_MAX), viewport);

export function savedPanelWidth(): number {
  try {
    const saved = Number(localStorage.getItem(KEY));
    return Number.isFinite(saved) && saved >= PANEL_MIN ? saved : PANEL_DEFAULT;
  } catch {
    return PANEL_DEFAULT;
  }
}

export function savePanelWidth(width: number) {
  try {
    localStorage.setItem(KEY, String(width));
  } catch {
    // Storage blocked: the width still applies for this visit.
  }
}
