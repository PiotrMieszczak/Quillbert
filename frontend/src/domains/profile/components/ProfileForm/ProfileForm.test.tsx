// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../../../../lib/api";
import { profileKey, type Profile } from "../../api/profile";
import { UserAvatar } from "../UserAvatar";
import { ProfileForm } from "./ProfileForm";

const api = vi.hoisted(() => ({ updateProfile: vi.fn(), uploadAvatar: vi.fn(), removeAvatar: vi.fn() }));

vi.mock("../../api/profile", async (original) => ({
  ...(await original<typeof import("../../api/profile")>()),
  ...api,
}));

const PROFILE: Profile = { displayName: "mira", tableName: null, styleGuide: null, email: "mira@example.com", avatarUrl: null };

afterEach(() => {
  cleanup();
  Object.values(api).forEach((fn) => fn.mockReset());
});

const renderForm = () => {
  const client = new QueryClient();
  client.setQueryData(profileKey, PROFILE);
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <UserAvatar email="mira@example.com" />
        <ProfileForm />
      </MemoryRouter>
    </QueryClientProvider>,
  );
};

const save = () => screen.getByRole("button", { name: "Save changes" }) as HTMLButtonElement;

describe("ProfileForm", () => {
  it("enables Save only once something changed, and Discard restores", () => {
    renderForm();
    expect(save().disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Display name"), { target: { value: "Mira" } });
    expect(save().disabled).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Discard" }));
    expect((screen.getByLabelText("Display name") as HTMLInputElement).value).toBe("mira");
    expect(save().disabled).toBe(true);
  });

  it("shows a saved name in the header avatar without a reload", async () => {
    api.updateProfile.mockResolvedValue({ ...PROFILE, displayName: "Vell", tableName: "Ashfall" });
    renderForm();
    expect(screen.getByRole("link", { name: "Settings" }).textContent).toBe("M");
    fireEvent.change(screen.getByLabelText("Display name"), { target: { value: " Vell " } });
    fireEvent.change(screen.getByLabelText(/Table or group/), { target: { value: "Ashfall" } });
    fireEvent.click(save());
    expect(api.updateProfile).toHaveBeenCalledWith({ displayName: "Vell", tableName: "Ashfall" });
    await vi.waitFor(() => expect(screen.getByRole("link", { name: "Settings" }).textContent).toBe("V"));
  });

  it("refuses an avatar over 2 MB before sending it", () => {
    renderForm();
    const big = new File([new Uint8Array(2 * 1024 * 1024 + 1)], "me.png", { type: "image/png" });
    fireEvent.change(screen.getByLabelText("Upload image"), { target: { files: [big] } });
    expect(screen.getByRole("alert").textContent).toMatch(/over 2 MB/);
    expect(api.uploadAvatar).not.toHaveBeenCalled();
  });

  it("says why the server refused an avatar", async () => {
    api.uploadAvatar.mockRejectedValue(new ApiError(415, "avatar must be a PNG, JPEG or WebP image"));
    renderForm();
    const file = new File(["%PDF"], "me.jpg", { type: "image/jpeg" });
    fireEvent.change(screen.getByLabelText("Upload image"), { target: { files: [file] } });
    expect((await screen.findByRole("alert")).textContent).toBe("avatar must be a PNG, JPEG or WebP image");
  });
});
