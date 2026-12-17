// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { UploadReview } from "./UploadReview";

afterEach(cleanup);

const file = new File(["x"], "Notes.md");
const props = {
  files: [{ id: "1", file, system: "" }],
  systems: [{ id: "dnd2024", name: "D&D 2024" }],
  onChange: vi.fn(),
  onRemove: vi.fn(),
  onCancel: vi.fn(),
  onUpload: vi.fn(),
};

describe("UploadReview", () => {
  it("asks for a system per file in the library", () => {
    render(<UploadReview {...props} />);
    expect(screen.getByLabelText("System for Notes.md")).toBeTruthy();
  });

  it("skips the system picker for campaign uploads", () => {
    render(<UploadReview {...props} pickSystem={false} />);
    expect(screen.queryByLabelText("System for Notes.md")).toBeNull();
    expect(screen.getByRole("button", { name: "Upload 1 file" })).toBeTruthy();
  });
});
