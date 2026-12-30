import { randomUUID } from "node:crypto";
import { test as base, expect, type APIResponse, type Locator, type Page } from "@playwright/test";

const API = "http://localhost:8100";

type Script = { reply: string; calls?: { name: string; args: Record<string, unknown> }[] };

/** A game master with their own account, doing what one does in the app. */
export class Gm {
  readonly page: Page;
  readonly email = `gm-${randomUUID()}@example.test`;
  readonly password = "correct-horse";

  constructor(page: Page) {
    this.page = page;
  }

  async signUp() {
    await this.page.goto("/");
    await this.page.getByRole("button", { name: "Create account" }).click();
    await this.fillLogin();
    await this.page.getByRole("button", { name: "Create account" }).click();
    await expect(this.page).toHaveURL(/\/campaigns$/);
  }

  async signIn() {
    await this.fillLogin();
    await this.page.getByRole("button", { name: "Sign in", exact: true }).click();
  }

  private async fillLogin() {
    await this.page.getByLabel("Email").fill(this.email);
    // By type: the label's text also names the "Forgot?" button inside it.
    await this.page.locator('input[type="password"]').fill(this.password);
  }

  /** Reads `path` of a campaign ("/c/<id>/characters") from the API, with this GM's own token. */
  async get(path: string): Promise<APIResponse> {
    const { origins } = await this.page.context().storageState();
    const session = origins.flatMap(({ localStorage }) => localStorage).find(({ name }) => name.startsWith("sb-"));
    if (!session) throw new Error("This GM is not signed in.");
    const { access_token } = JSON.parse(session.value) as { access_token: string };
    return this.page.request.get(path.replace(/^\/c\//, "/api/v1/campaigns/"), { headers: { Authorization: `Bearer ${access_token}` } });
  }

  /** Creates a campaign and returns its address, "/c/<id>". */
  async createCampaign(name: string): Promise<string> {
    await this.page.getByRole("button", { name: /new campaign/i }).first().click();
    const dialog = this.page.getByRole("dialog", { name: "New Campaign" });
    await dialog.getByLabel(/Campaign name/).fill(name);
    await dialog.getByRole("radio").first().click();
    await dialog.getByRole("button", { name: "Create campaign" }).click();
    await expect(this.page).toHaveURL(/\/c\/\w+/);
    return new URL(this.page.url()).pathname.split("/").slice(0, 3).join("/");
  }

  /** Asks Quillbert `question` and returns the panel. The model answers with `script`;
   *  tests share one backend, so two scripts for the same question are refused. */
  async ask(question: string, script: Script): Promise<Locator> {
    const saved = await this.page.request.post(`${API}/e2e/scripts`, { data: { question, ...script } });
    expect(saved.ok()).toBe(true);
    await this.page.getByRole("textbox", { name: "Message Quillbert" }).fill(question);
    await this.page.getByRole("button", { name: "Send" }).click();
    const reply = this.page.getByRole("article").filter({ hasText: script.reply.replace(/\s*\[S\d+\].*$/s, "") });
    await expect(reply).toBeVisible();
    return reply;
  }
}

export const test = base.extend<{ gm: Gm }>({
  gm: async ({ page }, provide) => {
    const gm = new Gm(page);
    await gm.signUp();
    await provide(gm);
  },
});

export { expect };
