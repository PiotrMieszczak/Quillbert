// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Combobox } from "./Combobox";
import { matching } from "./filter";

// jsdom hides popovers and has no showPopover.
HTMLElement.prototype.showPopover = function () {
  this.style.display = "block";
};

afterEach(cleanup);

const PEOPLE = [
  { value: "1", label: "Madame Vespera Vale" },
  { value: "2", label: "Łucja z Łodzi" },
  { value: "3", label: "Séraphine" },
];

function show(value = "", options: Parameters<typeof matching>[0] = PEOPLE) {
  const onChange = vi.fn();
  const onKey = vi.fn();
  render(
    <div onKeyDown={onKey}>
      <label htmlFor="giver">Given by</label>
      <Combobox id="giver" value={value} emptyLabel="No one" options={options} onChange={onChange} />
    </div>,
  );
  return { onChange, onKey, field: screen.getByRole<HTMLInputElement>("combobox", { name: "Given by" }) };
}
const names = () => screen.queryAllByRole("option").map((option) => option.textContent);
const type = (field: HTMLElement, value: string) => fireEvent.change(field, { target: { value } });

describe("matching", () => {
  it("ignores case and accents, and needs every word", () => {
    expect(matching(PEOPLE, "LODZI lucja").map((option) => option.value)).toEqual(["2"]);
    expect(matching(PEOPLE, "seraph").map((option) => option.value)).toEqual(["3"]);
    expect(matching(PEOPLE, "vale lucja")).toEqual([]);
  });

  it("puts word starts first but keeps groups together", () => {
    const options = [
      { value: "a", label: "Embassy", group: "Maps" },
      { value: "b", label: "Old Bass", group: "Maps" },
      { value: "c", label: "Bassar", group: "Factions" },
    ];
    expect(matching(options, "bass").map((option) => option.value)).toEqual(["b", "a", "c"]);
  });
});

describe("Combobox", () => {
  it("shows the current choice, opens the whole list on a click and picks by tap", () => {
    const { field, onChange } = show("3");
    expect(field.value).toBe("Séraphine");
    fireEvent.focus(field);
    expect(names()).toEqual([]);
    fireEvent.click(field);
    expect(names()).toEqual(["No one", "Madame Vespera Vale", "Łucja z Łodzi", "Séraphine"]);
    expect(screen.getByRole("option", { selected: true }).textContent).toBe("Séraphine");
    fireEvent.click(screen.getByRole("option", { name: "Madame Vespera Vale" }));
    expect(onChange).toHaveBeenCalledWith("1");
    expect(names()).toEqual([]);
  });

  it("works from the keyboard and never lets Enter submit the form", () => {
    const { field, onChange } = show();
    expect(fireEvent.keyDown(field, { key: "Enter" })).toBe(false);
    fireEvent.keyDown(field, { key: "ArrowUp" });
    expect(field.getAttribute("aria-activedescendant")).toBe(screen.getByRole("option", { name: "Séraphine" }).id);
    fireEvent.keyDown(field, { key: "ArrowDown" });
    fireEvent.keyDown(field, { key: "ArrowDown" });
    expect(fireEvent.keyDown(field, { key: "Enter" })).toBe(false);
    expect(onChange).toHaveBeenCalledWith("1");
  });

  it("picks the best match with Tab, and clears when the text is emptied", () => {
    const { field, onChange } = show("1");
    type(field, "luc");
    fireEvent.keyDown(field, { key: "Tab" });
    expect(onChange).toHaveBeenLastCalledWith("2");
    type(field, "");
    fireEvent.keyDown(field, { key: "Tab" });
    expect(onChange).toHaveBeenLastCalledWith("");
  });

  it("keeps the earlier choice on Escape and on leaving, and Escape closes only the list", () => {
    const { field, onChange, onKey } = show("1");
    type(field, "luc");
    fireEvent.keyDown(field, { key: "Escape" });
    expect(field.value).toBe("Madame Vespera Vale");
    expect(onKey).not.toHaveBeenCalled();
    type(field, "luc");
    fireEvent.blur(field);
    expect(field.value).toBe("Madame Vespera Vale");
    expect(names()).toEqual([]);
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.keyDown(field, { key: "Escape" });
    expect(onKey).toHaveBeenCalledTimes(1);
  });

  it("says when nothing matches, and then Enter picks nothing", () => {
    const { field, onChange } = show("1");
    type(field, "dragon");
    expect(screen.getByRole("status").textContent).toBe("No match for “dragon”");
    fireEvent.keyDown(field, { key: "Enter" });
    expect(onChange).not.toHaveBeenCalled();
  });

  it("lists options under their group", () => {
    const { field } = show("", [
      { value: "character:1", label: "Vespera", group: "Characters" },
      { value: "map:1", label: "Vesper Isle", group: "Maps" },
    ]);
    type(field, "vesper");
    expect(within(screen.getByRole("group", { name: "Maps" })).getByRole("option").textContent).toBe("Vesper Isle");
  });
});
