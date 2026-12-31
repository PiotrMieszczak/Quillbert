import { expect, Gm, test } from "./gm.ts";

const NOTES = `# The Ashfall Reach

## Port Authority

Harbourmaster Vessa Korrin runs the Port Authority in Paal and takes bribes in amber.
`;

test("a GM signs out, signs in again and finds their campaign (AC-009)", async ({ gm, page }) => {
  await gm.createCampaign("Ashfall Reach");

  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  await gm.signIn();

  await expect(page.getByRole("heading", { name: "Your Campaigns" })).toBeVisible();
  await expect(page.getByRole("link", { name: /Ashfall Reach/ })).toBeVisible();
});

test("an uploaded file is indexed, and an answer cites it (AC-002)", async ({ gm, page }) => {
  const campaign = await gm.createCampaign("Ashfall Reach");
  await page.goto(`${campaign}/documents`);
  await page.getByRole("button", { name: "Upload", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.locator('input[type="file"]').setInputFiles({ name: "paal.md", mimeType: "text/markdown", buffer: Buffer.from(NOTES) });
  await dialog.getByRole("button", { name: "Upload 1 file" }).click();
  // The worker looks for new files every two seconds.
  await expect(page.getByText("Indexed", { exact: true })).toBeVisible({ timeout: 20_000 });

  const reply = await gm.ask("Who runs the Port Authority in Paal?", { reply: "Harbourmaster Vessa Korrin runs it. [S1]" });

  await expect(reply.getByRole("list", { name: "Sources" })).toContainText("paal.md");
  await expect(reply).not.toContainText("not from your material");
});

test("a drafted NPC is saved only when the GM clicks Create (AC-013, BND-007)", async ({ gm, page }) => {
  const campaign = await gm.createCampaign("Ashfall Reach");
  const saves: string[] = [];
  page.on("request", (request) => {
    if (request.method() === "POST" && request.url().endsWith("/characters")) saves.push(request.url());
  });

  await gm.ask("Make me a harbourmaster.", {
    reply: "Here is a harbourmaster for you.",
    calls: [{ name: "open_character_draft", args: { name: "Vessa Korrin", role: "Harbourmaster" } }],
  });
  const draft = page.getByRole("article", { name: "Draft of Vessa Korrin" });
  await expect(draft).toContainText("not saved");
  expect(saves).toEqual([]);
  expect(await (await gm.get(`${campaign}/characters`)).json()).toMatchObject({ items: [] });

  await draft.getByRole("button", { name: "Create Vessa Korrin" }).click();
  await expect(draft).toHaveCount(0);
  expect(saves).toHaveLength(1);

  await page.goto(`${campaign}/npcs`);
  await page.reload();
  await expect(page.getByRole("main").getByText("Vessa Korrin")).toBeVisible();
});

test("a first reply stays when the history loads slower than the reply (#346)", async ({ gm, page }) => {
  await gm.createCampaign("Ashfall Reach");
  let asked = false;
  let held = false;
  let refresh = () => {};
  const refreshed = new Promise<void>((resolve) => (refresh = resolve));
  page.on("request", (request) => {
    if (request.method() === "POST" && request.url().endsWith("/messages")) asked = true;
    if (asked && request.method() === "GET" && request.url().endsWith("/conversations")) refresh();
  });
  // The first history is read before the reply is stored, and arrives after the page asked again.
  await page.route("**/conversations/*/messages", async (route) => {
    if (held || route.request().method() !== "GET") return route.fallback();
    held = true;
    const response = await route.fetch();
    await refreshed;
    await route.fulfill({ response });
  });

  const reply = await gm.ask("Make me a smuggler.", {
    reply: "Here is a smuggler for you.",
    calls: [{ name: "open_character_draft", args: { name: "Joss Pell" } }],
  });
  // Sending opens again once the stored history has replaced the live reply.
  await page.getByRole("textbox", { name: "Message Quillbert" }).fill("Thanks!");
  await expect(page.getByRole("button", { name: "Send" })).toBeEnabled();

  await expect(reply).toBeVisible();
  await expect(page.getByRole("article", { name: "Draft of Joss Pell" })).toBeVisible();
});

test("another GM cannot open the campaign (AC-010)", async ({ gm, browser }) => {
  const campaign = await gm.createCampaign("Ashfall Reach");

  const context = await browser.newContext();
  const stranger = new Gm(await context.newPage());
  await stranger.signUp();
  expect((await gm.get(`${campaign}/characters`)).status()).toBe(200);
  expect((await stranger.get(`${campaign}/characters`)).status()).toBe(404);

  await stranger.page.goto(campaign);
  await expect(stranger.page.getByText("Ashfall Reach")).toHaveCount(0);
  await expect(stranger.page.getByRole("heading", { name: /not found/i })).toBeVisible();
  await context.close();
});
