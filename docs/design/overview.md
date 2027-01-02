# Design

Screens, layout, and behaviour. Exact values live in [reference.md](reference.md).

## The prototype

**▶ [Open the interactive design](https://claude.ai/artifact/Mj2PbfYr7chU4rxyJtrZMh)**

This is the source of truth. It is the running prototype, not a picture of one — click
through the login and campaign picker into the workspace, switch views from the nav rail,
pick a card on the mind map, toggle the assistant panel, and resize below 900px to see the mobile
shell.

Prefer it over any screenshot. A screenshot captures one frame of one state and goes stale
silently; the prototype shows current behaviour, and interaction is most of what this
design specifies.

Two things to know about the link:

- It is **pinned to a published version**. Republishing the design does not change what
  this link shows until the share pin is moved — deliberate, so the documented design
  cannot shift underfoot mid-implementation.
- Fidelity is **high**. Colors, type, spacing, and interaction states are final as shown.

**Do not port the prototype's code.** It is a `.dc.html` reference with an inline runtime;
read it for structure, layout, and exact values only, and rebuild with the project's own
primitives (BND-004). Its values are transcribed into [reference.md](reference.md), which
is what implementation should follow.

Source project: Claude Design `ec1d38ec-c81f-42b8-8952-7a922851f405`, file
`Referee Workspace.dc.html`.

## Screen model

Two levels of routing. A top-level `screen`, and within the workspace, a `view`.

```mermaid
stateDiagram-v2
    [*] --> Login
    Login --> CampaignPicker: sign in / Google / create account
    CampaignPicker --> Login: sign out
    CampaignPicker --> Workspace: select campaign
    Workspace --> CampaignPicker: switch campaign

    state Workspace {
        [*] --> Overview
        Overview --> NPCs
        NPCs --> CharacterDetail
        Overview --> Players
        Players --> AddPlayer
        Overview --> Factions
        Factions --> FactionDetail
        Overview --> Quests
        Overview --> Documents
        Overview --> MindMap
        MindMap --> CharacterDetail: Open page
        Overview --> Sessions
        Overview --> Settings: avatar
    }
```

Every page has an address ([ADR-0052](../adr/adr-0052-page-addresses.md)):

| Address | Shows |
|---------|-------|
| `/login` | Sign in, or the campaigns when signed in |
| `/campaigns` | Campaign Picker; `/` leads here |
| `/library` | My library |
| `/settings/:tab` | Settings on that tab |
| `/c/:campaignId/:view` | A workspace page; without a view, Documents |
| `/c/:campaignId/:view/:id` | One record on that page: `npcs`, `players`, `factions`, `quests`, `regions`, `maps`, `sessions`, `adventures`, `crucible`, or `documents`, which scrolls to the file and flashes it |
| `/c/:campaignId/:view/new` | The form for a new one; on `documents`, the upload popup |
| `/c/:campaignId/npcs/:id/talks/:talkId` | An NPC's Talks tab, with one talk open in the panel |
| `/c/:campaignId/adventures/:id` | A written adventure; `?scene=12` opens a scene |
| `/c/:campaignId/adventures/check/:documentId` | The check of one uploaded adventure; `?finding=hole-2` opens a finding |

What a page is narrowed to follows a `?`: `npcs?relationship=`, `quests?status=`,
`documents?shelf=library`, `maps/3?marker=7`, `mindmap?focus=character:4`.

- Cards, rows, crumbs, connections, a marker's record, citations and *Open {name}* in the chat
  are links, so they open in a new tab. Map pins stay buttons: they are dragged.
- Back from a record returns to its list with the filter it had.
- A new record takes its own address once saved, in place of `new`, so Back does not reopen
  the form.
- A player character opened under `npcs` moves to `players`, and the other way round.
- A record that is gone, or belongs to another campaign, shows *This {quest} is not in this
  campaign. It may have been deleted.* and a link to its list.

Signed out, any address shows sign-in first and then its page. An address that leads nowhere,
or to a campaign the GM does not own, shows a full page with the Quillbert mark, *Page not
found* or *Campaign not found*, one line of text and *Go to your campaigns*. Leaving unsaved
writing asks *Leave without saving your changes?* The browser tab reads
*NPCs · {campaign} · Quillbert*.

## 1. Login

Full-viewport, vertically centred card on the login radial gradient.

- Card `max-width: 400px`, `--surface-raised`, `1px --border-subtle`,
  `--radius-panel`, `--shadow-card`, padding `26px 24px 24px`
- Brand lockup above the card: 84×84 tile, `--radius-brand`, gradient fill, the gold Quillbert mark
  (`frontend/public/quillbert-mark.svg`, 60px wide);
  "Quillbert" 27px/600 Source Serif 4 over "YOUR TTRPG ASSISTANT" 11px, `letter-spacing .14em`, muted
- "Sign in" heading 20px Source Serif 4; subtitle "Continue to your table"
- Email and password inputs: 44px, `--radius-button`, `--surface-sunken`,
  `1px --border-default`; focus border `--accent`
- "Forgot?" link right-aligned above the password field
- Primary button: 46px, `--accent` background, `--surface-app` text, `--shadow-accent`,
  hover `brightness(1.06)`
- OR divider — hairline with centred "OR"
- Google button: 44px, `--surface-elevated`, `1px --border-emphasis`, four-color G glyph,
  hover border `--border-emphasis` → `#5A6270`
- Footer: "New to Quillbert? Create account"

**Behaviour.** Real authentication through Supabase Auth
([ADR-0020](../adr/adr-0020-supabase-auth.md)). Sign in and Google advance to the app;
"Create account" switches the card to sign-up; when the project requires email confirmation,
submitting it replaces the card with a **Check your email** screen (envelope tile, the
address it was sent to, **Resend email**, and "Start over" / "Back to sign in") instead of
an inline message; "Forgot?" switches it to a reset request that
shows the same confirmation whether or not the address exists (AC-011). Following a reset
link shows a "New password" card until one is chosen. A session lands on the Campaign Picker. The same screen serves local and
hosted deployment (PRIN-004).

## 2. Campaign Picker

Full-viewport scroll on the landing radial gradient.

- Header row: brand lockup left; right cluster is "Sign out" plus a 40px avatar
  (`--radius-button`) showing the account's initial; it opens Settings
- "Your Campaigns" title; the subtitle reads "No campaigns yet. Start your first table."
  when the list is empty
- Responsive grid of campaign cards (`minmax(280px, 1fr)`, one column on a phone): a 150px
  banner (uploaded image, or the campaign's tint washed over the placeholder stripes),
  system badge top-left in the tint ("D&D 2014", "D&D 2024", "Traveller 2e"), title in
  Source Serif 4, meta line `Session {n} · {system}`, or `No sessions yet · {system}`
- A dashed "New campaign" tile, always last, opens the add-campaign modal
- Selecting a card enters that campaign's workspace. The workspace header shows the
  campaign's name and system; clicking it returns to the picker

**Add-campaign modal.** A native modal dialog (Escape and Cancel close it):

- **Banner upload** — a full-width 150px dashed drop target ("Add a banner image",
  PNG/JPG/WebP, max 10 MB, optional). Once an image is chosen it becomes a live preview of the card
  banner: the image, the system badge in its tint, the name typed so far, and **Change** /
  **Remove** chips. Wrong type or over 10 MB is refused inline before anything uploads
- **Campaign name** — required
- **Game system** — **mandatory**, one of the systems from `GET /systems`, as option
  tiles with an edition line (D&D 2014 "5e · 2014 rules", D&D 2024 "5e · 2024 revision",
  Traveller 2e "Mongoose 2nd ed."); three across on desktop, stacked on a phone. The
  system sets the campaign's tint: D&D 2014 `--rel-enemy`, D&D 2024 `--accent`,
  Traveller 2e `--rel-professional`
- Create is disabled until both a name and a system are set. On create, the campaign is
  added, the banner uploaded, and the app enters the workspace. If the banner upload
  fails after the campaign exists, the modal says so and the button retries just the
  upload (or opens the campaign once the image is removed)

Prototype: the Campaign Picker and New Campaign modal in the
[design artifact](https://claude.ai/artifact/Mj2PbfYr7chU4rxyJtrZMh).

## 3. Workspace shell

Desktop grid: columns `76px minmax(0,1fr) <panel>` where panel is `400px` open (the GM can
change it, see [AI panel](#ai-panel)) or a `56px` rail collapsed, animating over `--transition-panel`; rows `--header-height` then
content. `height:100vh; width:100vw`. The shell and main area are transparent over plain
`--surface-app` (the ambient background is off, see below); each view enters with `rise .3s`.

### Ambient background and theme

- **Ambient background** — off for now (#227): it distracted, and it had no pause control
  (WCAG 2.2.2). Screens show plain `--surface-app`, and no canvas or animation-frame loop
  runs. The code is kept: `<AmbientCanvas />` in `app/App.tsx` and the send `flare()` call
  in `AssistantPanel.tsx` are commented out, while `app/ambient/` (the "library" orrery
  scene) and `lib/flare.ts` are unchanged, so bringing it back is a one-line change
- **Theme** — dark by default, light on `<html data-theme="light">`. The choice is Dark,
  Light or Match device (`frontend/src/lib/theme.ts`, one store for every toggle), kept
  per device in `localStorage` (`rf-theme`: `dark`, `light` or `system`) and applied
  before first paint by `index.html`. Match device follows `prefers-color-scheme` live. A
  40px sun/moon toggle in the workspace, picker, library and Settings headers flips
  between Dark and Light; Settings → Appearance offers all three
- **Reduce motion** — Settings → Appearance sets `<html data-motion="reduce">`
  (`rf-motion`), which applies the same rules as `prefers-reduced-motion`

### Header

Spans all columns. `rgb(var(--scrim) / .72)` over the page behind it, bottom border
`1px --border-subtle`, `padding: 0 20px 0 100px`. Left: the **campaign switcher**, a
`--surface-raised` button with a 28px tint tile, the campaign name (13.5px/600) over
`{system} · Session {n}` (or `No sessions yet`) and an up-down chevron; it opens the campaign
picker. Then a `--border-default` divider and the **breadcrumb**: the open view's rail label.
Divider and breadcrumb hide below 900px. Right side: theme toggle, Sign out, avatar.

### Floating nav rail

`position: fixed; left: 18px; top: 50%; translateY(-50%)`. Collapsed 64px, icon-only;
expands to 232px over the page on hover or keyboard focus. `--surface-raised`,
`1px --border-strong`, `--radius-rail` (18px), shadow swaps with state.

A brand block heads the rail: the quill mark in a 42px tile, then the **Quillbert** wordmark,
divided from the items by a `--border-subtle` rule. Items, in order: Overview, NPCs, Players,
Factions, Regions, Quest Log, Documents, Maps, Crucible, Mind map, Sessions, each a 40px row with an 18px
stroke icon (`frontend/src/app/shell/NavIcon.tsx`; Crucible's is two crossed swords). The active item sits on
`--surface-elevated` with a `--text-primary` 600 label and a gold icon, and carries
`aria-current="page"`; hover fills `--surface-subtle` and turns the icon gold. No edge bar,
tilt or nudge. Labels and wordmark fade in only when expanded; collapsed items keep their
label as the accessible name.
The rail ends with the running version (*v1.17.0*, 11px `--text-muted`), readable while collapsed;
once the server is on a later release it turns into an `--accent` button, *Reload for v1.18.0*
(*Reload* while collapsed), and nothing reloads by itself. Settings has the same line at its foot,
which is where a phone shows it (#330).
Until a destination's view is built it is hidden from the rail and the tab bar, never shown
leading to placeholder content (`built` in `frontend/src/app/shell/navItems.ts`). NPCs,
Players and Factions read the cast API; the NPC relationship filter is applied by the
server. The tab
bar fills its four tabs from Home, NPCs, Party, Quests first, then any other built view, and
shows **More** only when something is left over.

### AI panel

Right column, `--surface-sunken`, left border `1px --border-subtle`. **⌘K / Ctrl+K**
opens it from anywhere and focuses the composer.

- **Collapsed** (desktop): a 56px rail with a ✦ button, a `⌘K` keycap, and a vertical
  "Ask Quillbert" label; any of them reopens the panel. Escape or the header chevron
  collapses it. Closing stops a reply in flight
- Header: 34px spark tile, **"Quillbert"** (Source Serif 4 16px) over "Answers from your
  documents", a "New conversation" ✎ button (`opacity .4` when there is nothing to
  reset), a **Wide chat** button and a collapse chevron (× on mobile). There are no modes, so no mode pill;
  provenance is shown per claim (below,
  [ADR-0026](../adr/adr-0026-one-assistant-claim-provenance.md)). There is no provider
  pill, because the provider is not a user choice
  ([ADR-0019](../adr/adr-0019-openrouter-privacy-routing.md))
- **Width** (desktop, #224): the Wide chat button (`aria-pressed`) switches between 400px and
  wide, 45% of the window up to 720px; it hides where the window has no room for more than
  400px. The panel's left edge is a handle (`role="separator"`, "Resize Quillbert"): drag it,
  press Left / Right for 24px steps, or double-click it to go back to 400px. It shows as a
  2px `--accent` line on hover, focus and drag. The width stays between 360px and what
  leaves the main area 480px, and follows the pointer with no animation. It is kept on this
  device (`localStorage` `qb-panel-width`) through reloads and collapsing; a smaller window
  narrows the panel without forgetting the chosen width. Quillbert can press the same
  button from the chat (`set_panel_width`)
- Empty state: one assistant message in which Quillbert introduces itself: "I'm Quillbert.
  Ask me about your rulebooks and campaign notes — I answer from what you've uploaded,
  cite the page, and tell you when something isn't there. Ask for ideas too, like plot
  fixes, hooks or an NPC: I mark those as ideas, never as your material." (Slice 2
  wording; slice 3 adds that it remembers what you save.) It is a frontend constant.
  It is not stored and makes no model call
- Message list: `gap 20px`. The user's message is a right-aligned `--surface-elevated`
  bubble (`14px 14px 4px 14px`, max 85%). Quillbert's reply has **no bubble**: a name row
  (20px quill mark + "Quillbert", Source Serif 4 13px) over 14px/1.65 text. Messages that
  arrive live enter with `rise .25s`; loaded history renders still, so the swap from the
  live reply to the stored one never re-animates
- **Reading indicator**, from send until the first words: one quiet status line (#227).
  A still 18px Quillbert mark beside the current step's label, which has a slow shimmer
  (`qb-shimmer 2s`), the only loop on screen; finished steps sit above it in
  `--text-muted` with a still check. The steps follow the run's real events, never a
  script: "Searching your documents" until the AG-UI search result arrives, then that
  step checks off with its real label ("Searched 2 documents · 6 passages") and "Writing
  the answer" shimmers until text arrives. When the reply starts a character, quest or place draft (ADR-0037), that
  step becomes "Drafting <name>…" (the name or quest title once its streamed argument
  closes, else "a character", "a quest" or "a place"); earlier drafts of the same reply check off as "Drafted <name>". If
  text came first, the same "Drafting <name>…" line sits under it until the run ends
- **Word reveal**: the streamed reply appears word by word, one word per 42ms. The pace
  is steady so a
  bursty stream still flows rather than jumping; only when the reveal is more than 40
  words behind does it show several words per step. The last word waits until it is
  complete. Each word fades in (`qb-fade .25s`, opacity only). A still 7×15px accent block
  trails the text and goes when the reply ends; the mark beside the name stays still.
  History and reduced motion show the text at once
- **Idea marking** (slice 2) per paragraph — the safety mechanism (PRIN-006), not
  decoration. A paragraph with no resolved citation gets a 2px `--accent` left border and
  a leading mono 11.5px label "✦ Idea — not from your material", so it does not rest on
  colour alone. A paragraph that opens with "Idea:" is marked even when it carries a
  citation, since a citation there would be a cited invention. Other cited paragraphs
  render plainly. Paragraphs are blank-line-separated blocks of the reply; a line that
  opens with "Idea:" also starts a new block, so an idea never joins the cited line
  above it. A title line right above a cited paragraph makes no claim, so it renders as a
  plain heading (Source Serif 4 15px/600) with no label: a Markdown heading, or one line
  under eight words with no sentence end whose every word is a label ("NPC", "page") or
  appears in the reply's cited text, and never a list item or an "Idea:" line (#226). Any
  other short line may be a claim, so it keeps the label. A list of two or more questions, with
  the one line above it, asks and claims nothing, so it has no label either (ADR-0056).
  Bold text and "- " lists are drawn as such; the model is asked for plain text but writes
  them now and then.
  A paragraph Quillbert marked `[Crucible]` quotes the Crucible engine: a
  2px `--border-emphasis` left border and the same mono label, "From
  Crucible", with the marker and any source label left out (ADR-0040). One marked
  `[Screen]` rests on the record open on the page and looks the same, labelled "From your
  screen" (ADR-0046)
- **Cut-off note**: a reply the token ceiling cut ends with "Cut off at the length limit.
  Ask Quillbert to continue, or for a shorter version." in `--text-secondary` 13px, under
  the reply text. A reply the provider's content filter stopped ends, in the same style, with
  "The AI provider's content filter stopped this reply, so it may end early. Try rewording the
  request."; in a talk, the same sentence without the last part (#341)
- **Citations**: `[Sn]` in the text renders as a small superscript number. Once the reply
  has finished writing, source **chips** fade in together under it (`qb-fade .25s`, no
  overshoot): mono 11.5px, 26px tall — the number in `--accent`, the filename, and `p. N` in
  `--text-muted`. The chip's tooltip adds the heading and an SRD source's attribution
  ("SRD 5.2 · CC-BY-4.0"). A saved note cites as its filename
  (`note-old-tam-kept-the-signet.md`). A chip is a button: for a note it opens the note's page; for
  a file it opens Documents, scrolls to that document and flashes its row (an `--accent` outline
  and wash, `qb-flash 2s`), since there is no viewer for files yet. On mobile it first closes
  the sheet
- **Actions** under a finished reply (not the intro): **Copy**, which turns to a green
  "Copied" with a check for 1.6s. **Save to notes** (bookmark icon)
  stands beside it, except under a refusal. *Retry* on a finished reply waits on a regenerate
  endpoint, since re-asking would duplicate the stored exchange
- **Note card** ([ADR-0060](../adr/adr-0060-saving-a-note-from-the-chat.md)): takes the place of
  Save to notes under the reply, whether the GM or Quillbert opened it. `--surface-raised`,
  `--border-default`, `--radius-card`, no coloured side bar. Mono state line "Note · not saved", the
  title in the display face, the text in a field that grows to 280px, "Keep only what is true in
  your campaign. Quillbert will cite it as fact.", then **Save note** and **Discard**. A failed
  save keeps the text and says why. Once saved it is one row: a green bookmark, the title,
  "Saved to notes", **View** (the note's page) and **Undo**, which deletes the note
  and brings the card back. A note the campaign already held says "Already in your notes" and has
  no Undo. Buttons are 44px tall on a phone
- Composer: `--surface-raised` card whose border moves to `--border-emphasis` on focus;
  an auto-growing textarea (`max-height: 120px`, placeholder "Ask about your
  documents…"), a `⌘K` keycap while empty (desktop), and a send button that is muted
  while empty and fills `--accent` once there is text. **No attach button**, because
  files enter through Documents. **No quick-prompt chips** until they can be answered
  (removed 2026-10-21); the intro says what to ask. **No "Viewing …" context chip**: the
  run takes no view context yet. Enter sends, and Shift+Enter adds a new line. While a
  reply streams the textarea stays open for drafting, but sending is blocked
- Auto-scrolls to the newest message
- **Talk mode** ([ADR-0051](../adr/adr-0051-npc-talks.md)): while a talk is open the header
  shows the NPC's 34px portrait (initial without one), the name, and "In character · not
  canon" in `--accent` with a bubble icon; **‹ Leave** replaces New conversation and goes
  back to Quillbert's last conversation. A strip under the header says "{First} knows her
  record" with a **GM secret** switch (`--secret-border` when on; it sends `npc_secret`,
  DEC-004) and **What {first} was given**, which shows the last reply's list. The GM's line
  is the usual bubble; a `[bracketed]` aside in it shows as a mono "GM" chip and muted text.
  The NPC's reply has a name row with a 20px portrait; a `*gesture*` line renders in
  `--text-secondary` italics, speech in Source Serif 4 15px. No Idea labels: the whole talk
  is not canon. A reply that offers a check ends in a box "{Skill} check · You roll. Pick
  what happened." with a Success and a Failure row and **Passed** / **Failed**, which send
  "[{Skill} — success]" or "[{Skill} — failure]" as the GM's next line. What the reply made up for the party to act on (a job, a name, a place, a price),
  sent as a last "[New: …]" line, shows apart under the speech: a `--surface-raised` row with a
  2px `--accent` left rule, "New · not canon" in `--accent`, then the item (#338). A
  `*gesture*` that shares a line with speech still renders as a gesture. Under a reply, **Copy**
  and **Keep in notes**, which opens the NPC's page with the reply added to the GM notes,
  unsaved (ADR-0011). The composer says "Speak to {first}…  [GM notes in brackets]".
  Quillbert opens a talk with `open_talk`
- Failure: a `RUN_ERROR`, a dropped stream or a network failure shows an error card under
  the question — red-tinted, "Quillbert couldn't finish that answer", the reason, an
  accent **Retry** and an outlined **Edit question** that puts the question back in the
  composer. The failed reply is not kept

## 4. Workspace views

| View | Content |
|------|---------|
| **Overview** | Hero block plus a 4-up stat grid and a recent-activity list |
| **NPCs** | Relationship filter chips (All / Allies / Enemies / Family / Pro / Neutral) over a card grid. Cards show portrait, name, role, level, location, tags, and a relationship-coloured accent |
| **Players** | Party cards showing character and player name, class, level; "Add Player" opens a form view |
| **Factions** | Cards with name, type, influence, reach, motto, relationship colour; member count once membership exists (#150) |
| **Maps** | A list of the campaign's maps with an inline "Add map". A map opens in place of the list: its name (edit in place), Upload/Replace image, Add marker and Delete map over a pan-and-zoom viewport, with a 300px side panel. The panel shows the map's tags as toggle chips (pick some to show only their markers) or, when a pin is selected, the marker form: title, description, GM notes marked *Private*, tags (chips, with an input that offers the campaign's existing tags and accepts a new one), a six-column icon picker, colour and link. Under the link: an Open button for the linked record and, for a region, its tile, name, kind, where it sits and summary, read-only. Leaving with unsaved edits asks first. The open map and marker are in the address. Quillbert opens a map (`open_map`) and fills in a link for the GM to save (`link_marker`). Pins are 40px round buttons holding a 26px drawing, and keep their size while zooming. The drawings are game-icons.net silhouettes by Lorc and Delapouite (CC BY 3.0); the credit line under the picker is a licence condition. Not from the prototype: there is no design for this screen yet (ADR-0032) |
| **Quests** | Built (#249), layout C as approved 2026-12-21. A *New quest* gold button by the title; status tabs (Available / In progress / Completed / Failed / Inactive) with counts; under them, the tab's quests as a 330px list beside the open quest. A row has the 30px gradient glyph tile (colour from the status, the title's letter), title, *Subquest of …* in `--quest-subquest`, and step marks: one 14×6px mark per step (narrowing in a tight row), done in `--accent`, the next outlined while in progress, `n / m` beside, *Not tracked* at 0. A **+1 step** button sits on every row that can take a step and saves at once. The open quest is edited in place like the NPC page: title in Source Serif 4, status select, step marks with − and +, Reactivate on failed and inactive (status and steps save at once); Summary, What the party knows, Given by (a character), Where (a region, named with the place it sits in), Subquest of, Reward, Steps; its subquests with *Add subquest*; the GM secret box (violet, *Only you see this*) and Connections on the right, under the fields when the pane is narrow. Writing saves with *Save changes* / *Discard*; leaving unsaved writing asks first. The overflow menu holds Delete, confirmed in place (*Its subquests move up a level*). On a phone the list shows alone, each quest a full card as an NPC is on the NPCs page (44px tile, title in Source Serif 4, a two-line summary, a 44px **+1 step**, no selected state), and a quest opens full screen with *← Quest Log*. Past 16 steps the marks become one track, so the count stays on their line |
| **Regions** | Built (#250), layout B as approved 2026-12-21: the region page is the hub. A 230px tree column on the left holds the *Regions* title, a gold *New place* button and every place nested, with carets, a gold star on notable places, and the open place tinted gold; the open place's branch opens by itself. Right of it, breadcrumbs over the open place, edited in place like the NPC page: the kind tile (a gradient from the kind's `--kind-*` colour with a stroke drawing), the name in Source Serif 4, a kind select, a *Notable* toggle (*Notable in {parent}* when on) and *Inside*. Under the head, **Notable here**: a scrolling strip of cards for the notable places anywhere under this one, a deeper one labelled *· in {its place}*; one tap opens it. Then Summary, What the party sees, **Read aloud** (italic Source Serif 4 on a gold wash, fully bordered), *In {place} · n* with the places directly inside and *+ Add a place* (kind one step smaller), Tags (comma-separated), the GM secret box and Connections. Everything saves with *Save changes* / *Discard*; leaving unsaved writing asks first. The overflow menu holds Delete, confirmed in place (*The places inside move up a level*; quests set there keep going without a place). On a phone the page shows alone with an *All places* button that swaps in the tree |
| **Crucible** | Built (#259), the fight-field layout as approved 2026-12-21 ([ADR-0038](../adr/adr-0038-combat-forecasting-prep-tool.md)). The title is the open encounter's name (*Crucible* on the list) with a subtitle (*Set up · unsaved*, *Forecast*, *Replay · fight n of 1000*); a segmented control on the right switches **Encounters / Set up / Forecast / Replay**, each disabled until it has something. *Encounters*: a gold *New encounter* button over the saved encounters (name in Source Serif 4, *n in the party vs m foes · posture*), each with *Open* and *Delete*, which turns into *Delete {name}?* **Delete** / **Keep** in the row. A campaign whose system has no rules pack (none today) shows *Crucible can't fight {system} yet* in a gold wash instead of *New encounter*, and its saved encounters offer only *Delete* (#283). *Set up*: the name field, then in D&D 2024 the fight's size ([ADR-0049](../adr/adr-0049-encounter-difficulty.md)): *High · 23,800 of 35,100 XP* (*Over budget* in gold, *Not sized yet* while a level or CR is missing), *How big it is, not who wins* with the SRD credit, a 6px bar with a tick where each budget ends, the three budgets, and a line each for a missing level or CR, a CR above the party's level and more than two foes per character; when Quillbert sized it by the GM's own rule, that rule stands above the SRD's count. Then **Party** and **Foes** cards side by side. A fighter row has a 32px ring (`--side-party` blue, `--side-foes` red) with the character's portrait, read live from the cast, or initials when there is none (*G×4* for a group), the name, a meta line (level, AC, HP, first attack or spells) and a tag: *Player*, *Cast NPC*, *Typed*, *Idea* (dashed violet: Quillbert's stat line, not the GM's notes) or a gold *Fill AC*, *Fill HP* or *Fill attack* for the first thing it lacks, or *Check HP* when an idea foe's AC, HP or damage is far from SRD creatures of about its CR, with the range in its editor; a value the sheet does not have reads *AC missing*, never a stand-in number, and blocks Save and Run. A row opens in place into a stat-block editor ruled top and bottom in `--statblock-rule`: AC, HP, How many and CR (foes, D&D 2024) or Level, Initiative, each attack on its own row (Attack, To hit, Damage, *Remove*) with *Add attack*, Attacks a turn (with *Worked out from Fighter 17.* beside it until the GM types over it), Spells in English or Polish, and spell attack, DC, mod and slots for levels 1 to 9 once it has spells, with *Caster level* first for a foe; a level, spell attack or DC Quillbert left out is asked for like a missing AC ([ADR-0047](../adr/adr-0047-crucible-spellcasting.md)). Damage the sheet has but Crucible cannot read in full stays empty and shows *Fill damage* ([ADR-0044](../adr/adr-0044-crucible-reads-sheets.md)). In a **Traveller** campaign ([ADR-0041](../adr/adr-0041-combat-rules-packs.md), #284) the row reads *STR 7 · DEX 10 · END 8 · Protection 3 · Rifle +1, 3D*, wrapping rather than cutting the weapon, with a gold *No weapon* when the fighter would use bare hands; the editor has STR, DEX, END, Protection, Unarmed skill and How many, then each weapon under a hairline (Weapon, Damage, Skill, *Ranged* / *Melee*, *Remove weapon*) and *Add weapon*. Its examples are *Autopistol* and *3D-3*, or *Blade* and *2D*, where D&D's are *Scimitar* and *1d6+2*. No AC, HP, level, spells or party posture appears there, in the list, in the forecast or in the replay, whose bar is STR + DEX + END. *Add from Players* / *Add from NPCs* list the cast to pick from (AC, HP, initiative, saves, attacks and spellcasting come from the sheet where it has them); *Quick stat line* adds a blank fighter. *Read the sheets again*, above both cards while someone in the fight has a sheet, takes their values from the sheets once more, unsaved. Under the party, *How the party plays*: Steady / Conserve / Blaze of Glory with one line on what it means. A gold wash says *Quillbert filled this from the chat* while a chat draft is unsaved. *Discard changes* (only while something is unsaved) and *Save encounter* as secondary buttons and the gold *Run 1,000 fights* sit bottom right, with what still blocks a run beside them. *Forecast*: the headline in Source Serif 4 (*Out of 1,000 fights the party wins 994. A PC dies in 38.*, the deaths in `--outcome-death`), *Edit encounter* and *Run again*; the posture control with the median rounds, seed and engine; the **fight field**, 1,000 8px dots best to worst (`--outcome-clean`, `--outcome-drop`, `--outcome-death`, a TPK as an outlined ring so it differs by shape), each a button that replays its fight; the counts with their 95% interval in points; a gold wash above the odds when party members fought without some of their spells, naming them; the kept fights (Typical, Worst, Best, First death) as cards with *Replay*; *Not modelled* chips and the assumptions. A changed setup shows the old odds under a note to run again; going back to a setup that already ran since the campaign was opened (its posture, *Discard changes*, reopening it) shows that setup's own results again (#302). *Replay*: a 290px initiative spine (initiative, name, a *Down*, *Stable*, *Dead* or *Fled* tag in text, HP `n / max` in mono and a 3px bar that turns gold under half) with the acting fighter raised and named in gold; beside it the turns newest first in Source Serif 4, the dice in mono and, on the current turn, *Why:* with the top three options and their scores; then back, play/pause, next, a turn slider and *Turn n of m*. Quillbert can fill setup, switch the posture, resize the fight to a difficulty, read the sheets again, run and open a replay from the chat; none of that saves, and none of it acts over the GM's unsaved changes ([ADR-0040](../adr/adr-0040-crucible-ag-ui-tools.md)) |
| **Documents** | List with type badge, page count, meta line, status pill (`Indexed` green / `Processing` accent / `Queued` muted / `Failed` red) and a progress bar. A toolbar holds the hint *Drop files anywhere on this page to upload.* and a gold **Upload** button. Upload, or files dropped anywhere on the page, open the *Upload to {campaign}* popup (native dialog: Escape and Cancel close it and return focus, and Escape there leaves the Quillbert panel open): an upload zone, then the staged files with *Upload N files* / *Cancel*. Once sent, each file shows an `Uploading` row until the API accepts it, then the real `Queued` row; an `Uploading` row has **Cancel**, which aborts the request and drops the row;
a refused file stays as a red `Failed` row with the server's reason and a dismiss button;
a stored document has a remove (trash) button that turns into **Remove** / **Keep** before
anything is deleted; bytes the campaign already has show "already in the library as …" and add no row. The list polls while anything is queued or processing. Loading, load-error (with *Try again*) and empty states sit where the list goes |
| **A note** | Built (#350), as approved 2027-01-02 ([ADR-0061](../adr/adr-0061-notes-are-read-and-edited.md)). Documents has three tabs, *This campaign*, *Notes* and *My library*; notes are only on theirs, newest first, never among the files. A row shows a `NOTE` badge and the title, and the whole row opens the note in place of the list, under *‹ All notes*: one card, at most 780px wide, with the title (600 26px) and the text (16.5px) in Source Serif 4, both edited in place, and *Your note, saved 1 January. Quillbert cites it as fact.* between them. Unsaved changes pin a bar to the card's foot: *Not saved yet. Until you save, Quillbert answers from the old text.*, *Discard*, *Save changes*. What Quillbert changed (`edit_note`) has a dashed `--accent` border on a gold wash, and the bar says *Quillbert changed this.* Leaving with unsaved changes asks first. The overflow menu holds *Delete note*, confirmed in place. On a phone buttons are 44px tall and the bar leaves room for the round Quillbert button |
| **Mind map** | Built (#304), layout C as approved 2026-12-29: a free board of records and their connections. See [§5](#5-mind-map) |
| **Sessions** | Built (#276), layout A as approved 2026-12-27. A gold *New session* button by the title; under it every session, newest first, as a sideways-scrolling strip of date tiles (day over month in a 46px tile) with the title and *Summary saved* or *No summary yet*, the open one outlined in `--accent`. The open session is one card, edited in place: its date tile, the title in Source Serif 4, *Played on*, *Length* and *Tags* on one line, then **Log** (Inter) beside **Summary** (Source Serif 4), both plain text that grows with the writing. *Not saved yet*, *Discard* and *Save changes* pin to the card's foot while there is unsaved writing, which is kept when the GM moves to another page or campaign, as is a drafted card in the chat; signing out, closing the tab or starting a new conversation asks before losing either; switching sessions over it is refused with a note. The overflow menu holds Delete, confirmed in place. **Summarise the log** sits by the Summary label once a log is saved. The draft takes the summary's place on a gold wash (*Draft from this log, not saved*): each paragraph ends with the numbers of the log lines it rests on, and a number selects that line in the log and scrolls to it, while the draft stays in view beside it. An idea sits in a dashed box, *Idea, not from your log. It isn't saved.* Under it, *Save summary* / *Edit* / *Draft again* / *Discard draft*; the tile reads *Summary in draft* (#277). Under 620px of card width (a phone, or a narrow window beside the open panel) a Log / Summary switch shows one column at a time. In the chat, a drafted session is a card with its date tile, a source line per field, and *Create session* / *Edit on page* / *Discard*; changes to a saved one are filled in on the page, with *Save changes* / *Undo* / *Show the page* on the card |
| **Settings** | Reached via avatar, not the rail |
| **My library** | A top-level screen from the Campaign Picker header (*My library*), and the *My library* tab on Documents. The Documents list and upload. Upload and page-wide drop open the same popup as Documents; its staged list shows each file with a system select (*All systems* by default; from a campaign's tab, that campaign's system), a *Set all* select, and *Upload N files* / *Cancel*. Rows show a mono tag chip per system, none for every system. Every one of the GM's campaigns reads it ([ADR-0027](../adr/adr-0027-layered-knowledge-admin-vault.md)). A citation from the library shows *My library* in the chip's tooltip and doesn't open Documents. The shared vault is an external service ([#112](https://github.com/PiotrMieszczak/Quillbert/issues/112)) |

### Detail views

**Character detail** — portrait with upload, name, role, level, disposition, last seen;
AC / HP / Speed; a stat grid (`--surface-elevated` tiles, mono label over Source Serif 4
value); connections list with relationship dots; quote; GM notes. Player characters add a
block with player name, class, race, background, XP, pronouns, and bonds.

Built: a card on NPCs or Party opens the character in place of the list, and **Add NPC** /
**Add Player** open the same page empty. The page is the record's identity, then tabs:

- **Identity** at the top: a 124×156 portrait (`--radius-tile`), the name in Source Serif 4
  (34px, 700), the one-line role, then pills (`--radius-pill`): the relationship select with
  its dot, species (and class for a player), and location; blank facts get no pill. A pill
  is capped at 240px: longer text ends in "…" and the tooltip shows all of it. A
  saved NPC has a **Talk to {first name}** button (ghost, an accent speech-bubble icon) left
  of the menu, which opens a talk in the AI panel (ADR-0051). A
  saved record has a **More actions** (⋯) menu at the right holding **Delete**, which turns
  into **Remove** / **Keep** first. The portrait tile takes a dropped PNG, JPG or
  WebP, and the upload mark in its corner picks a file. Without a picture it shows the
  name's initial and a click anywhere on it picks a file. With one, a click opens the
  **portrait viewer**: a native dialog with the picture whole, never enlarged past its own
  size, over a bar with **Download** (the stored bytes, named after the character, e.g.
  `madame-vespera-vale.png`) and a close button. Escape and a click outside close it too,
  and focus returns to the tile. A portrait an image model made says *Generated image* in
  that bar only; the tile has no badge (ADR-0036 decision 5). Quillbert can open it from
  the chat (`show_portrait`). A picked image previews at once and uploads on **Save changes**. Once
  filled, the name and role read as a heading: their field shows only on hover and focus.
- **Tab bar** under it, pinned to the top of the view while scrolling: underlined tabs, the
  active one with a gold rule, on the left; on the right, once something changes (or on a
  new record), the status with **Discard** / **Cancel** and **Save changes** / **Create**.
  An error shows on the line below.
- **Tabs**: **Sheet** (the system's sheet), **Story** (bio, quote and **Voice**, "How they
  speak and move", up to 600 characters; then location, disposition, last seen, level and
  tags, side by side), **Player** for a player character (player name, class, race,
  background, XP, pronouns, bonds), and **Talks** for a saved NPC. Arrow keys move
  between tabs.
- **Talks** (#229, [ADR-0051](../adr/adr-0051-npc-talks.md)): a panel "Talks with {name}", one
  line saying a talk is in character and never canon, and a primary **New talk**. Each past
  talk is a row: the date, the GM's first line, the NPC's last spoken line in Source Serif 4,
  "N lines" and "Check offered" when a reply offered one, and **Continue ›**, which reopens
  it in the panel. No talks yet: "No talks yet." under the button.
- **Side column** (280px) beside every tab: the **GM secret** box, the GM notes typed over in
  place on `--secret-wash` with a full `--secret-border` and a lock icon, marked *Only you
  see this*, over **Connections** on a saved record. Below 900px it stacks under the tab.
- **Connections** (#151, [ADR-0048](../adr/adr-0048-record-connections.md)): one row per
  connected record, on the pages of characters, factions, quests and places alike. A row has a
  dot in the kind's colour, the name, and under it what it is, the kind in words and the
  label (*NPC · enemy · hunts her*); a click opens that record, and the pencil opens the row's form. Quests a
  character gave (*Quest · gave it*) and quests set in a place (*Quest · set here*) are listed
  with an outlined dot and no pencil, because they are changed on the quest. *+ Add* opens a
  form: *With* (an autocomplete grouped NPCs, Party, Factions, Quests, Places), *Kind* and *In
  a few words*. It has its own *Save* / *Cancel*, and *Remove*, which asks first; Enter saves the
  connection and not the page. A half-typed form is still there when the GM comes back.
- **Connection card** in the chat: both names, the kind, the label, and under each filled field
  its source or the Idea mark, with *Create connection* / *Discard*. Once created it reads
  *Saved*, with a link to the first record.

There is no separate edit mode. Every value is typed over in place, in a sunken field with a
faint border, as in the add-campaign modal, so an empty record shows where to type and a hint
never reads as content. Nothing is saved before **Save changes**, and leaving with unsaved
changes asks first.

The Sheet tab is drawn from the campaign system's sheet
([ADR-0030](../adr/adr-0030-sheet-schemas.md)) as one stat block card, in the D&D Beyond
manner: the sheet's sections in order, parted by a 2px `--statblock-rule` that fades to the
right, with section headings and field labels in `--statblock-label`. On a saved record a
section with nothing in it is hidden; an *Add to the sheet* line under the block opens it.
The section with weapons or attacks always shows, empty or not (#283).
A new record shows every section. Up to twelve `int` fields are tiles (`--surface-app`
with a border, mono label over a Source Serif 4 value); in a D&D campaign the six ability
tiles show the modifier large, above the score. A tile's label sizes to its own tile, from
11px down to 9px, wraps between words and never breaks inside one; an ability tile too narrow
for its name at 9px shows the key (*CON*), with the full name as tooltip and accessible name
(#274). More than twelve, such as every skill, are a ruled list of name and rating, read down in
columns. A field labelled `Skill (Speciality)` right after `Skill` is its speciality: indented
under it, named without the skill, and never split from it across columns. The list
shows only the fields the character has; an "+ Add…" autocomplete adds one at its minimum, and
"Show all N" opens the whole list as on paper. `text`
fields sit side by side, label above. A `list` field is a table drawn as a grid on
`--surface-sunken`: cells are borderless and take an inset accent ring on focus, with add
row below and remove on hover; an empty one says *None yet*. A system with no saved sheet
shows a note in place of the block. Cards show the portrait too. Not built yet:
the Appears in side card (no data behind it yet), a Sheet PDF action.

**Faction detail** — name, type, influence, reach, motto, goal, members, connections,
GM notes.

Built: a faction card and **Add faction** open the same edit-in-place page as a character,
with one tab, **Overview** (motto, goal, influence, reach), pills for influence and reach,
and the **GM secret** box and **Connections** beside it. No stat block. Only the name is required. Not built
yet: members, so cards show no member count.

### Settings

The GM's own settings, opened from the avatar in the Campaign Picker or the workspace
header. A full page like My library, not a workspace view: it belongs to the account, so it
needs no campaign. A back button returns to where the GM came from.

- Page title, then a tab bar: Profile, Sign-in and security, Assistant, Connections,
  Appearance, Your data. `role="tablist"`; Left/Right move between tabs and wrap,
  Home/End jump to the ends. The active tab has a 2px `--accent` underline.
- Each tab has an address (`/settings/profile`, `security`, `assistant`, `connections`,
  `appearance`, `data`). Changing tab replaces it, so Back leaves Settings in one step. An
  old `/#connections` link still lands on its tab.
- Content column `max-width: 760px`; Connections uses `1080px` for its catalog grid.
  At 900px or less the tab bar scrolls sideways with no visible scrollbar.
- No AI Gateway card. The model and provider are configuration, not a user choice
  ([ADR-0019](../adr/adr-0019-openrouter-privacy-routing.md)), so the GM has nothing to
  read or set there.

- **Profile.** An avatar card (96px tile, Upload image, Remove; uploads at once) and a
  Profile card with Display name and Table or group. Save and Discard enable only once a
  field changed. The header avatar shows the picture, or the display name's initial.
- **Sign-in and security.** Email (read-only with "comes from your Google account" when
  there is no password; otherwise Change email, confirmed from both inboxes), Password
  (current, new, repeat, and a reset link; a Google-only account gets "Add a password"
  instead), Ways you sign in (Google connect or disconnect, never the last way in), and
  Other devices ("Sign out everywhere else").
- **Connections.** The GM's connections as rows that expand to the tools Quillbert may
  use (ticking needs a Test first) and a switch per campaign, then "Add a source": a
  catalog grid with filter chips (All, Notes, Boards). A card shows the catalog's
  own description. Cards and rows carry a 40px icon tile: Notion, Miro and Obsidian
  show their official marks on their brand colours (fixed in both themes, never
  recoloured); Custom server, and a connection with no known app, show our server line
  icon in `--accent`. Only apps with their own MCP server are listed. Server apps open a side sheet (name, address, token, a "What leaves
  Quillbert" strip, a consent tick that gates Test and connect); Test pre-ticks the app's
  allowlisted read tools. Sign-in apps say "Coming soon" until #197.
  No cap on connections (ADR-0035): the header counts them. A row and the side sheet
  both carry "What's in it", the GM's one line the assistant reads to pick sources.
  Each row shows the last Test's status as icon plus word (Not tested, Connecting,
  Connected, Not reached); it is not stored, so a fresh visit starts at Not tested. The
  token is never shown: **Replace token** (or **Add token**) opens a password field
  with Save token and, when one is saved, Remove token. **Remove** turns into
  **Remove** / **Keep** before anything is deleted.
- **Appearance.** Theme as three radio cards with a preview each (Dark, Light, Match
  device), and a Reduce motion switch. Both stay on this device.
- **Assistant.** One "How I write" card: the style guide in a Source Serif 4 15/1.6 textarea,
  a `n / 4,000` counter, and Discard and Save.

Tabs not described here are specified in their issues under epic #188.

### Autocomplete fields

A picker whose list grows with the campaign is an autocomplete, `ui/components/Combobox`, not a
native select (#286): a quest's Given by, Where and Subquest of, a region's Inside, a map
marker's Links to (grouped Places, Characters, Factions, Maps) and the stat block's "+ Add…". Short
fixed lists, such as quest status or region kind, stay native selects.

- A click, typing or an arrow key opens the list; focus alone does not. Typing narrows it by
  every word, ignoring case and accents ("lodz" finds "Łódź"), with word starts first
- Arrows move, Enter or Tab picks, Escape closes the list only. Leaving with a click elsewhere
  keeps the earlier choice. The empty choice ("No one", "Nothing") is first and clears the field
- Nothing found reads "No match for “…”"
- The list opens in the top layer under the field, or above it when there is more room there:
  at least 220px wide, at most 300px high, `--surface-elevated`, `1px --border-emphasis`,
  `--radius-md`, `--shadow-card`; the active row has `--accent-wash`, the current choice
  `--accent` text. On touch, the field and its rows are 44px high

### Toasts

Short notices over the page, from `ui/components/Toast`. The first source is document
processing (#54): when a document of the open campaign finishes while the GM is on any other
view, a toast says so. Nothing shows for documents already finished when the app loads, or
while Documents is open.

- **Indexed**: green check, "{name} is ready". **Awaiting OCR**: accent info mark, "{name}
  needs text recognition". **Failed**: `--rel-enemy` mark and border, "{name} couldn't be
  processed" over the server's reason
- **View** opens Documents on that document and dismisses the toast; × and Escape (while
  focused) dismiss it. Success and OCR leave after 6s, and hover or focus stops the clock; a
  failure stays
- Documents with the same outcome that finish within 2s share one toast ("3 documents are
  ready"); a failure is never merged into a success. At most three show, the rest wait
- `--surface-elevated`, `1px --border-emphasis`, `--radius-tile`, `--shadow-card`, max 460px.
  Bottom-centre of the main column on desktop; at the top on a phone, clear of the tab bar
  and FAB and above the chat sheet
- The stack is an always-mounted `aria-live="polite"` region; success and OCR are
  `role="status"`, failure is `role="alert"`. None takes focus. They enter with `rise .25s`,
  or at once under reduced motion

## 5. Mind map

Layout C, *free board* ([ADR-0050](../adr/adr-0050-mind-map-page.md)).

- **Cards**: 178×48 in the map's units. Kinds differ by shape and picture, not colour alone:
  a character is a pill with an initial and its ring in the relationship colour, filled with
  the accent wash for a player; a faction has square corners and a banner; a quest has
  rounded corners and a page; a place has a dashed border and a pin
- **Lines** run straight between card centres, under the cards. A connection has its kind's
  colour and words, *Enemy: rivals*; a link kept on a quest or a place is thinner and grey
  (*Gave it*, *Set here*, *Subquest*, *Inside*); anything not saved is dashed
- **Picking a card** keeps it, its neighbours and their lines lit and dims the rest. The side
  panel shows its name, *Open page*, and the same **Connections** section as its record page.
  With nothing picked, the panel explains the board and lists the kinds
- **Moving a card** saves its place by itself. Dragging from the dot on a card's edge to
  another card opens the connection's form in the panel; nothing is stored until *Connect*
- **Header**: chips for the four kinds of record (turning the last one off brings all back),
  quest status, *Search the map* (lights matches; Enter moves to them) and the gold *Add
  connection*
- **Keyboard**: Tab reaches each card, Enter picks it, arrow keys move the picked card
- **Empty**: no records explains what to add first; no connections says how to draw one
- **At ≤900px** there is no board: a list of records with a count of connections, then one
  record with its Connections section and *All records* to go back
- Every record page's Connections section has *Show on the mind map*

## 6. Mobile (≤900px)

- Nav rail hidden; main becomes a single column with bottom padding for the tab bar
- **Bottom tab bar** — fixed, `--tabbar-height`, `--surface-tabbar` (no blur), top border `1px --border-subtle`. Five items: Home,
  NPCs, Party, Quests, More. Active `--accent`, inactive `--text-muted`
- **More sheet** — bottom sheet, `--surface-raised`, rounded top `--radius-rail`, grab
  handle, `rise` entrance, dimming backdrop. Rows: Factions, Adventures, Documents, Maps,
  Mind map, Sessions
- **AI panel** — a bottom sheet, `--panel-height-mobile` (86vh), rounded top `20px`, grab
  handle, `transform: translateY(105% | 0)` over `--transition-sheet`, with backdrop.
  A 54px round accent ✦ FAB at `bottom: 80px` opens it
- Grid reflows: stats → 2 columns, stat block → 3 columns, settings → 1 column,
  player detail → 1 column at ≤560px

Layout mode is tracked in JS as well as CSS, because it changes behaviour: the AI panel
defaults **open on desktop** and **closed on mobile**.

## Interaction rules

- **Transitions** — rail `.26s`, panel column `.28s`, sheets `.3s`, hover `.15s`, all on
  `--ease`; springy entrances on `--ease-spring`
- **Backdrops** — `--backdrop`, no blur; clicking dismisses. Nothing in the app uses
  `backdrop-filter`
- **Campaign cards** pop in staggered (`qb-pop .6s`), and under a mouse tilt toward the
  cursor (`perspective(900px)`, up to 7°/9°, lifted 4px) with an `--accent-hover` sheen
  that follows it
- **Hover depth** — cards lift border colour toward `--border-emphasis`
- **Focus** — inputs move their border to `--accent`
- **Scroll** — 9px custom scrollbar, `--scrollbar-thumb`, transparent track

## Adventures

Adventures are written here ([ADR-0054](../adr/adr-0054-written-adventures.md), #219), and
uploaded ones checked ([ADR-0053](../adr/adr-0053-adventure-review.md), #218). Both are designed
in the Claude Design file as *Storyline*. The list shows the written ones, newest first, with
what is not saved yet, then *Check an uploaded adventure*.

### Writing one

- **New adventure** — a starting layout: *Five-room dungeon*, *Five-node mystery*, *The quest* or
  *Empty*. It lays out empty scenes named after their beat, which the GM renames, moves or drops
- **Read** — title, status, levels, place, then the storyline: premise, hooks, the numbered line
  of scenes, endings, and the open scene below. Under it, who is in it and its quests, as links
- **Two voices** — *Read aloud* is a neutral box with a speaker and Source Serif. *Only for you* is
  a `--secret` box with a lock: a scene's GM notes, *what is really going on*, *if nobody steps in*
  and the notes. Icon, words and typeface differ, not only colour (AC-019). In the form each says
  whether Quillbert reads it
- **Edit** and **Add scene** — the same page with every part a field. A bar that stays in view
  says what is not saved, with *Discard* and *Save changes*. The writing survives a look at
  another page; closing the tab or signing out asks first
- **From Quillbert** — what it fills in is dashed `--accent` with the word *Idea*, on the field and
  on the scene in the line, until the GM rewrites or saves it. *Undo Quillbert's changes* takes
  back only its own
- **Drafted in the chat** ([ADR-0055](../adr/adr-0055-adventure-draft-in-one-call.md)) — a card under
  the reply with the whole outline: premise, the two *Only for you* boxes, hooks, numbered scenes,
  endings, each part with its source or *✦ Idea*. *From your campaign* lists the names it found,
  *Not in the campaign yet* the others, each with a button to draft or add it. *Create*, *Edit on
  page*, *Discard*
- **Adventure | Check** — the second tab runs the check below on what is saved, and shows the
  number of plot holes found
- **Narrow** — on a phone the line runs down the page, the open scene sits inside it, and the bar
  keeps clear of Quillbert's button

### Checking an uploaded one

- **Start** — the indexed files of the campaign and of *My library*. *Check for plot holes*
  on a Documents row starts the check at once
- **Before a check** — what it looks for, *The whole file* or *Only some pages* (a file with
  more than one page), and the button. While it runs, the GM can use other pages
- **Head** — the file's name, the tag *Uploaded file*, which pages were read and how many
  could not be, the number of plot holes, and *Check again*. Nothing is stored; a reload
  offers the check again
- **The storyline** — hooks on the left, the scenes as a numbered line that wraps into rows,
  endings on the right. A scene with plot holes carries their number in `--rel-enemy`; a hook
  says what it is missing. A hole that belongs to no scene stands above the line. With no
  scenes found, the holes are a list, worst first
- **The open scene** — the scene of the worst hole opens first. Its text from the file, and
  beside it each hole: its kind, the problem, the quotes with their page, and *Idea for a fix*
  in a dashed `--accent` box, so an idea never looks like the file's own words
- **Using the ideas** ([ADR-0057](../adr/adr-0057-upgrading-a-checked-adventure.md)) — *Use this fix*
  under each idea for a fix, *Use this hook* under each new hook. A bar that stays in view counts
  what is picked and holds *Make it an adventure*. That takes a few minutes; the GM can use other
  pages. Then *Open the draft*, and the fixes that were not worked in are named
- **What opens** — the form of a new adventure with every scene. A fix is dashed `--accent` with
  *Before the fix* and the old text under it; other fields say *From your file, page 3* or *Summed up
  from your file, page 3*. The file's own words are in each scene's GM notes
- **One written here** — the button is *Work the fixes in*, then *See the changes*: its form, with
  each change before and after and *Undo Quillbert's changes*
- **Narrow** — the three columns stack. On a phone (≤900px) the line runs down the page and
  the open scene sits inside it

## Adventure Creator

The Adventure Creator, the same assistant beside an editor for drafts too large for the
panel ([ADR-0026](../adr/adr-0026-one-assistant-claim-provenance.md)), has its own page,
designed in the same prototype:

**▶ [Open the interactive design](https://claude.ai/artifact/Mj2PbfYr7chU4rxyJtrZMh)**

The adventure editor and the list are built as *Adventures* above, on the later Storyline design. This
one still covers the clue board, the empty state, an AI proposal
awaiting acceptance, and mobile — plus the two distinctions the page lives or dies on:
read-aloud versus GM-private text, and AI draft versus accepted content.

## Gaps requiring design

Listed in [mvp-scope.md](../mvp-scope.md) and repeated here as build blockers:

1. Upload interaction and its immediate feedback
2. Extraction `Failed` state and retry
3. Empty states for a new campaign — the first thing a new user sees
4. ~~How a citation renders inside an assistant bubble~~ — specified under
   [AI panel](#ai-panel); the prototype is updated alongside the panel build
