// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../../../../lib/api";
import { PortraitGenerator } from "./PortraitGenerator";

const draft = new File(["png"], "portrait.png", { type: "image/png" });
const generatePortrait = vi.fn(async () => draft);

vi.mock("../../api/characters", () => ({
  usePortraitPrompt: () => ({
    data: { description: "Ansel, Abbess.", style: "painterly", styles: ["painterly", "ink", "watercolour"] },
    isLoading: false,
  }),
  generatePortrait: (...args: unknown[]) => generatePortrait(...(args as [])),
}));

globalThis.URL.createObjectURL = () => "blob:draft";
globalThis.URL.revokeObjectURL = () => {};

afterEach(() => {
  cleanup();
  generatePortrait.mockClear();
});

describe("PortraitGenerator", () => {
  it("starts from the suggested description and keeps a draft only when asked", async () => {
    const onUse = vi.fn();
    render(<PortraitGenerator campaignId="c1" characterId="7" onUse={onUse} />);

    const description = screen.getByLabelText("What the portrait shows, physically only") as HTMLTextAreaElement;
    expect(description.value).toBe("Ansel, Abbess.");
    fireEvent.change(description, { target: { value: "An old abbess with a lamp" } });
    fireEvent.change(screen.getByLabelText("Style"), { target: { value: "ink" } });
    fireEvent.click(screen.getByRole("button", { name: "Generate" }));

    await screen.findByAltText("Generated portrait draft");
    expect(generatePortrait).toHaveBeenCalledWith("c1", "7", "An old abbess with a lamp", "ink");
    expect(onUse).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Use this portrait" }));
    expect(onUse).toHaveBeenCalledWith(draft);
  });

  it("shows the server's message when the model declines", async () => {
    generatePortrait.mockRejectedValueOnce(new ApiError(422, "The image model declined this description. Try different wording."));
    render(<PortraitGenerator campaignId="c1" characterId="7" onUse={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Generate" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Try different wording");
  });
});
