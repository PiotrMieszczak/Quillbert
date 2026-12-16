// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useAuthStore } from "../../store";
import { SecuritySettings } from "./SecuritySettings";

const api = vi.hoisted(() => ({
  changeEmail: vi.fn(),
  changePassword: vi.fn(),
  connectGoogle: vi.fn(),
  disconnectGoogle: vi.fn(),
  requestPasswordReset: vi.fn(),
  setNewPassword: vi.fn(),
  signOutOthers: vi.fn(),
}));

vi.mock("../../api", () => api);
vi.mock("../../../../lib/supabase", () => ({ supabase: {} }));

afterEach(() => {
  cleanup();
  Object.values(api).forEach((fn) => fn.mockReset());
});

const signedIn = (...providers: string[]) => {
  const user = { email: "mira@example.com", identities: providers.map((provider) => ({ provider })) };
  useAuthStore.setState({ ready: true, session: { user } as never, recovering: false });
  render(<SecuritySettings />);
};

const type = (label: string | RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe("SecuritySettings", () => {
  it("offers a Google-only account Add a password and no password change", async () => {
    api.setNewPassword.mockResolvedValue(undefined);
    signedIn("google");
    expect(screen.queryByLabelText("Current password")).toBeNull();
    expect(screen.queryByRole("button", { name: "Change email" })).toBeNull();
    type("Password", "longenough");
    type("Repeat password", "longenough");
    fireEvent.click(screen.getByRole("button", { name: "Add a password" }));
    expect(api.setNewPassword).toHaveBeenCalledWith("longenough");
    expect((await screen.findByRole("status")).textContent).toMatch(/sign in with your email/);
  });

  it("changes a password only with the current one", async () => {
    api.changePassword.mockRejectedValue(new Error("Your current password isn't right."));
    signedIn("email");
    type("Current password", "wrong");
    type("New password", "short");
    type("Repeat new password", "short");
    fireEvent.click(screen.getByRole("button", { name: "Update password" }));
    expect(screen.getByRole("alert").textContent).toMatch(/at least 8/);
    expect(api.changePassword).not.toHaveBeenCalled();

    type("New password", "longenough");
    type("Repeat new password", "longenough");
    fireEvent.click(screen.getByRole("button", { name: "Update password" }));
    expect(api.changePassword).toHaveBeenCalledWith("mira@example.com", "wrong", "longenough");
    expect((await screen.findByRole("alert")).textContent).toBe("Your current password isn't right.");
  });

  it("tells the GM to check both inboxes after asking for a new email", async () => {
    api.changeEmail.mockResolvedValue(undefined);
    signedIn("email");
    fireEvent.click(screen.getByRole("button", { name: "Change email" }));
    type("New email", "new@example.com");
    fireEvent.click(screen.getByRole("button", { name: "Send confirmation" }));
    expect((await screen.findByRole("status")).textContent).toMatch(/Check both inboxes/);
    expect(screen.getByText("mira@example.com")).toBeTruthy();
  });

  it("won't disconnect Google when it is the only way in, and says why", () => {
    signedIn("google");
    const disconnect = screen.getByRole("button", { name: "Disconnect" }) as HTMLButtonElement;
    expect(disconnect.disabled).toBe(true);
    expect(screen.getByText(/only way to sign in/)).toBeTruthy();
    cleanup();
    signedIn("google", "email");
    expect((screen.getByRole("button", { name: "Disconnect" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("signs out other devices only", async () => {
    api.signOutOthers.mockResolvedValue(undefined);
    signedIn("email");
    fireEvent.click(screen.getByRole("button", { name: "Sign out everywhere else" }));
    expect(api.signOutOthers).toHaveBeenCalled();
    expect((await screen.findByRole("status")).textContent).toBe("Signed out everywhere else.");
  });
});
