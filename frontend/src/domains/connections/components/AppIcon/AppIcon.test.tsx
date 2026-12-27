// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { AppIcon } from "./AppIcon";

afterEach(cleanup);

const icon = (catalogId: string | null) => render(<AppIcon catalogId={catalogId} />).container.firstElementChild as HTMLElement;

describe("AppIcon", () => {
  it("shows the app's own mark for a known catalog app", () => {
    for (const id of ["notion", "miro", "obsidian"]) {
      const tile = icon(id);
      expect(tile.dataset.icon).toBe(id);
      expect(tile.getAttribute("aria-hidden")).toBe("true");
      expect(tile.textContent).toBe("");
      cleanup();
    }
  });

  it("shows the server icon for Custom, no app or an unknown one", () => {
    for (const id of ["custom", null, "srd"]) {
      expect(icon(id).dataset.icon).toBe("server");
      cleanup();
    }
  });
});
