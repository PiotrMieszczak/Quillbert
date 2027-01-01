import type { Page } from "@playwright/test";
import { expect, test } from "./gm.ts";

/** Counts the files sent to the campaign, which is how a note is saved. */
const uploads = (page: Page) => {
  const sent: string[] = [];
  page.on("request", (request) => {
    if (request.method() === "POST" && request.url().endsWith("/documents")) sent.push(request.url());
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
  await expect(page).toHaveURL(new RegExp(`${campaign}/documents`));
  await expect(page.getByRole("main").getByText("note-the-abbey-bell.md")).toBeVisible();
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
  await expect(page.getByRole("main").getByText("note-the-blind-ferryman.md")).toBeVisible();
});
