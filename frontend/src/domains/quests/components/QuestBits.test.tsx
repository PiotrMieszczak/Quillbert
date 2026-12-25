// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { StepMarks } from "./QuestBits";

afterEach(cleanup);

describe("StepMarks", () => {
  it("draws one mark a step for a short quest", () => {
    render(<StepMarks quest={{ status: "inprogress", stepsDone: 5, stepsTotal: 12 }} />);
    const marks = screen.getByRole("img", { name: "5 of 12 steps" });
    expect(marks.children).toHaveLength(13);
  });

  it("draws one track once the marks would no longer fit a row", () => {
    render(<StepMarks quest={{ status: "inprogress", stepsDone: 13, stepsTotal: 40 }} />);
    const marks = screen.getByRole("img", { name: "13 of 40 steps" });
    expect(marks.children).toHaveLength(2);
    expect(marks.textContent).toBe("13 / 40");
  });
});
