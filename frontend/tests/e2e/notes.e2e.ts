import type { Page } from "@playwright/test";
import { expect, test } from "./gm.ts";

/** Counts the notes sent to the campaign. */
const uploads = (page: Page) => {
  const sent: string[] = [];
  page.on("request", (request) => {
    if (request.method() === "POST" && request.url().endsWith("/notes")) sent.push(request.url());
  });
  return sent;
};

test("a reply saved as a note is cited in a later conversation (AC-020, BND-007)", async ({ gm, page }) => {
  const campaign = await gm.createCampaign("Ashfall Reach");
  const sent = uploads(page);
  const reply = await gm.ask("What is wrong with the abbey bell?", { reply: "The abbey bell is cracked and rings by itself at low tide." });

  await reply.getByRole("button", { name: "Save to notes" }).click();
  await expect(reply.getByRole("textbox", { name: "Note title" })).toHaveValue("What is wrong with the abbey bell?");
  await expect(reply.getByRole("textbox", { name: "Note text" })).toHaveValue("The abbey bell is cracked and rings by itself at low tide.");
  expect(sent).toEqual([]);

  await reply.getByRole("textbox", { name: "Note title" }).fill("The abbey bell");
  await reply.getByRole("button", { name: "Save note" }).click();
  await expect(reply.getByText("Saved to notes")).toBeVisible();
  expect(sent).toHaveLength(1);

  await reply.getByRole("link", { name: "View" }).click();
  await expect(page).toHaveURL(new RegExp(`${campaign}/documents/\\d+$`));
  await expect(page.getByRole("textbox", { name: "Note", exact: true })).toHaveValue("The abbey bell is cracked and rings by itself at low tide.");
  await page.getByRole("link", { name: "All notes" }).click();
  await expect(page.getByRole("main").getByRole("link", { name: "The abbey bell" })).toBeVisible();
  // The worker looks for new files every two seconds.
  await expect(page.getByText("Indexed", { exact: true })).toBeVisible({ timeout: 20_000 });

  await page.getByRole("button", { name: "New conversation" }).click();
  const later = await gm.ask("When does the abbey bell ring?", { reply: "It rings by itself at low tide. [S1]" });
  await expect(later.getByRole("list", { name: "Sources" })).toContainText("note-the-abbey-bell.md");
});

test("Quillbert drafts a note the GM saves and undoes", async ({ gm, page }) => {
  const campaign = await gm.createCampaign("Ashfall Reach");
  const sent = uploads(page);
  const reply = await gm.ask("Remember that the ferryman is blind.", {
    reply: "Here is the note to check.",
    calls: [{ name: "open_note_draft", args: { language: "English", title: "The blind ferryman", text: "The ferryman is blind." } }],
  });
  await expect(reply.getByRole("textbox", { name: "Note title" })).toHaveValue("The blind ferryman");
  expect(sent).toEqual([]);

  await reply.getByRole("button", { name: "Save note" }).click();
  await reply.getByRole("button", { name: "Undo" }).click();
  await expect(reply.getByRole("textbox", { name: "Note text" })).toHaveValue("The ferryman is blind.");
  expect(await (await gm.get(`${campaign}/documents`)).json()).toEqual([]);

  await reply.getByRole("button", { name: "Save note" }).click();
  await expect(reply.getByText("Saved to notes")).toBeVisible();
  const opened = await gm.ask("Open my note about the blind ferryman.", {
    reply: "Opening it.",
    calls: [{ name: "open_page", args: { page: "documents", name: "The blind ferryman" } }],
  });
  await expect(opened).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Title", exact: true })).toHaveValue("The blind ferryman");
});

test("a changed note answers from its new text, and an older reply keeps what it cited (#350, BND-007)", async ({ gm, page }) => {
  const campaign = await gm.createCampaign("Ashfall Reach");
  const main = page.getByRole("main");
  const text = page.getByRole("textbox", { name: "Note", exact: true });
  const first = await gm.ask("Who guards the lighthouse?", {
    reply: "Here is a note on the lighthouse.",
    calls: [{ name: "open_note_draft", args: { language: "English", title: "The lighthouse", text: "Maren guards the lighthouse." } }],
  });
  await first.getByRole("button", { name: "Save note" }).click();
  await first.getByRole("link", { name: "View" }).click();
  await page.getByRole("link", { name: "All notes" }).click();
  await expect(main.getByText("Indexed", { exact: true })).toBeVisible({ timeout: 20_000 });
  const before = await gm.ask("Who keeps the lighthouse lit?", { reply: "Maren keeps it lit. [S1]" });
  await expect(before.getByRole("list", { name: "Sources" }).getByRole("link")).toBeVisible();

  const changes: string[] = [];
  page.on("request", (request) => {
    if (request.method() === "PUT") changes.push(request.url());
  });
  await gm.ask("Change the lighthouse note: it is Osric, not Maren.", {
    reply: "The change is on the page.",
    calls: [{ name: "edit_note", args: { language: "English", note: "The lighthouse", replace: [{ old: "Maren guards", new: "Osric guards" }] } }],
  });
  await expect(text).toHaveValue("Osric guards the lighthouse.");
  await expect(main.getByText("Quillbert changed this.")).toBeVisible();
  expect(changes).toEqual([]);

  await main.getByRole("button", { name: "Save changes" }).click();
  await expect(main.getByRole("button", { name: "Save changes" })).toBeHidden();
  expect(changes).toHaveLength(1);
  await page.getByRole("link", { name: "All notes" }).click();
  await expect(main.getByText("Indexed", { exact: true })).toBeVisible({ timeout: 20_000 });
  const after = await gm.ask("And who guards the lighthouse now?", { reply: "Osric does now. [S1]" });
  await after.getByRole("list", { name: "Sources" }).getByRole("link").click();
  await expect(text).toHaveValue("Osric guards the lighthouse.");

  const [{ id }] = await (await gm.get(`${campaign}/conversations`)).json();
  const messages: { content: string; citations: { attribution: string | null; documentId: number | null }[] }[] = await (await gm.get(`${campaign}/conversations/${id}/messages`)).json();
  const cited = messages.find(({ content }) => content.startsWith("Maren keeps"))?.citations[0];
  expect(cited).toMatchObject({ documentId: null, attribution: "Earlier version" });
});
