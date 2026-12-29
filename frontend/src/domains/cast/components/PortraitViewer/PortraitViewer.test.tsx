// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { inCampaign } from "../../../../lib/inCampaign";
import { RecordPage } from "../RecordPage";
import { portraitFileName } from "./fileName";

const noop = () => {};
const page = (portrait: { src: string | null; generated?: boolean; startOpen?: boolean }) =>
  render(inCampaign(
    <RecordPage
      listLabel="NPCs" list="npcs" name="Madame Vespera Vale" onName={noop} namePlaceholder="Name" subtitle="" onSubtitle={noop} subtitlePlaceholder="Role"
      relationship="neutral" onRelationship={noop} isNew={false} dirty={false} busy={false} canSave saveLabel="Save changes" error={null}
      onSave={noop} onDiscard={noop} onRemove={noop}
      portrait={{ accept: ["image/png"], onPick: noop, ...portrait }}
      tabs={[{ key: "sheet", label: "Sheet", content: null }]}
    />,
  ));

beforeEach(() => {
  // jsdom has no modal dialogs.
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new Event("close")); };
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("the portrait on a record page", () => {
  it("opens full size and gives focus back when closed", () => {
    page({ src: "blob:p", generated: true });
    expect(screen.queryByText("AI")).toBeNull();
    const tile = screen.getByRole("button", { name: "View portrait of Madame Vespera Vale" });
    fireEvent.click(tile);
    expect(screen.getByRole("dialog", { name: "Portrait of Madame Vespera Vale" })).toBeTruthy();
    expect(screen.getByText("Generated image")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(tile);
  });

  it("closes on a click outside, not on the picture", () => {
    page({ src: "blob:p", startOpen: true });
    expect(screen.queryByText("Generated image")).toBeNull();
    fireEvent.click(screen.getByAltText("Portrait of Madame Vespera Vale"));
    fireEvent.click(screen.getByRole("dialog"));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("downloads the stored image under the character's name", async () => {
    vi.stubGlobal("fetch", async () => ({ blob: async () => new Blob(["x"], { type: "image/webp" }) }));
    let saved = "";
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      saved = `${this.href} ${this.download}`;
    });
    page({ src: "blob:p", startOpen: true });
    fireEvent.click(screen.getByRole("button", { name: "Download" }));
    await waitFor(() => expect(saved).toBe("blob:p madame-vespera-vale.webp"));
  });

  it("keeps the file picker: alone when empty, in the corner when filled", () => {
    page({ src: null });
    expect(screen.getByLabelText("Add a portrait")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /View portrait/ })).toBeNull();
    cleanup();
    page({ src: "blob:p" });
    expect(screen.getByLabelText("Change portrait")).toBeTruthy();
  });
});

describe("portraitFileName", () => {
  it("keeps letters of any language and falls back without a name", () => {
    expect(portraitFileName("Żółty O’Brien", "image/jpeg")).toBe("żółty-o-brien.jpg");
    expect(portraitFileName("???", "image/png")).toBe("portrait.png");
  });
});
