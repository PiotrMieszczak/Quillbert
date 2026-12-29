// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { inCampaign } from "../../../../lib/inCampaign";
import { RecordPage } from "./RecordPage";

afterEach(cleanup);

const noop = () => {};
const page = (dirty: boolean, pills?: string[]) => inCampaign(
  <RecordPage
    listLabel="NPCs"
    list="npcs"
    name="Vex"
    onName={noop}
    namePlaceholder="Name"
    subtitle=""
    onSubtitle={noop}
    subtitlePlaceholder="Role"
    relationship="neutral"
    onRelationship={noop}
    isNew={false}
    dirty={dirty}
    busy={false}
    canSave
    saveLabel="Save changes"
    error={null}
    onSave={noop}
    onDiscard={noop}
    onRemove={noop}
    pills={pills}
    tabs={[
      { key: "sheet", label: "Sheet", content: <p>the sheet</p> },
      { key: "notes", label: "GM notes", content: <p>the notes</p> },
    ]}
  />,
);

describe("RecordPage", () => {
  it("shows the first tab, and another on click or arrow key", () => {
    render(page(false));
    expect(screen.getByText("the sheet")).toBeTruthy();

    fireEvent.click(screen.getByRole("tab", { name: "GM notes" }));
    expect(screen.getByText("the notes")).toBeTruthy();
    expect(screen.queryByText("the sheet")).toBeNull();

    fireEvent.keyDown(screen.getByRole("tab", { name: "GM notes" }), { key: "ArrowRight" });
    expect(screen.getByText("the sheet")).toBeTruthy();
  });

  it("offers Save beside the tabs only once something changed", () => {
    const { rerender } = render(page(false));
    expect(screen.queryByRole("button", { name: "Save changes" })).toBeNull();

    rerender(page(true));
    expect(screen.getByRole("button", { name: "Save changes" })).toBeTruthy();
  });

  it("shows each fact as a pill whose tooltip holds the full text, and skips blank ones", () => {
    const long = "On the road between settlements, tracking signs of undead activity";
    render(page(false, ["Human", "", long]));
    expect(screen.getByText(long).getAttribute("title")).toBe(long);
    expect(screen.getByText("Human")).toBeTruthy();
    expect(document.querySelectorAll("[title]").length).toBe(2);
  });
});
