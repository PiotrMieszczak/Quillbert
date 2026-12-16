// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { profileKey, type Profile } from "../../api/profile";
import { StyleGuideForm } from "./StyleGuideForm";

const api = vi.hoisted(() => ({ updateProfile: vi.fn() }));

vi.mock("../../api/profile", async (original) => ({
  ...(await original<typeof import("../../api/profile")>()),
  ...api,
}));

const PROFILE: Profile = { displayName: "Mira", tableName: null, styleGuide: null, email: null, avatarUrl: null };

afterEach(() => {
  cleanup();
  api.updateProfile.mockReset();
});

const renderForm = () => {
  const client = new QueryClient();
  client.setQueryData(profileKey, PROFILE);
  render(
    <QueryClientProvider client={client}>
      <StyleGuideForm />
    </QueryClientProvider>,
  );
};

describe("StyleGuideForm", () => {
  it("counts characters, caps the field at 4,000 and saves the trimmed text", async () => {
    api.updateProfile.mockResolvedValue({ ...PROFILE, styleGuide: "Grim." });
    renderForm();
    const box = screen.getByLabelText("Style guide") as HTMLTextAreaElement;
    expect(box.maxLength).toBe(4000);
    fireEvent.change(box, { target: { value: " Grim. " } });
    expect(screen.getByText("7 / 4,000")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(api.updateProfile).toHaveBeenCalledWith({ styleGuide: "Grim." });
    await vi.waitFor(() => expect((screen.getByRole("button", { name: "Save" }) as HTMLButtonElement).disabled).toBe(true));
    expect((screen.getByLabelText("Style guide") as HTMLTextAreaElement).value).toBe("Grim.");
  });
});
