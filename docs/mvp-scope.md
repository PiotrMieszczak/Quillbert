# MVP Scope

The design defines the **target product**. This document defines what **v1 ships**.

Every screen in the design is built — the design is the source of truth for the
interface. The distinction is how much *behaviour* sits behind each screen in v1.

## Scope tiers

| Tier | Meaning |
|------|---------|
| **Full** | Built to the design, backed by real persistence and real logic |
| **Local** | Built to the design, persisted locally, no AI or derived behaviour |
| **Read-only** | Built to the design, renders real data, editing deferred |
| **Deferred** | Not in v1; route exists and states it is coming |

## Status at v1.7.0

The tiers below are the target. This table says what runs today: **Built** (in a
release), **Partial** (some of the section runs), **Planned** (not started).

| Area | Status | What runs, and what does not |
|------|--------|------------------------------|
| Authentication | Built | Supabase email/password, Google, password reset; every route owner-scoped |
| Shell and navigation | Partial | Login, campaign picker, shell, mobile shell. Settings is Planned (PR #210) |
| Documents | Built | Upload (PDF, Markdown, text, DOCX), extraction, OCR, hybrid search, personal library |
| Assistant | Partial | Quillbert profile, streaming, citations and marked ideas, cut-off flag, GM-connected MCP sources (ADR-0031). NPC and player-character drafts, quest drafts, place drafts, session logs and notes to save or change (ADR-0060, ADR-0061), shown as a card in the chat through AG-UI tools, with stats from the system's sheet (ADR-0037). Planned: read tools, faction drafts, style guide, in-character chat, wizard-vault (ADR-0029) |
| Maps | Built | Atlas, markers, tags, links; marker text is a source (v1.7.0) |
| NPCs, Players, Factions | Built | Lists, tabbed record pages, portraits, generated NPC portraits (ADR-0036), per-system sheets. Relationship filters and faction emblems are Planned |
| Regions | Built | #250 (under #215) |
| Adventures | Built | Writing one scene by scene, a source once saved, with changes filled in from the chat (#219, ADR-0054); a whole one drafted in the chat (#314, ADR-0055); the check of an uploaded adventure for plot hooks and plot holes (#218, ADR-0053), and making it an adventure to edit with the picked fixes in it (#315, ADR-0057) |
| Quests | Built | #249 (under #215) |
| Connections | Built | Between characters, factions, quests and places, on their pages and from the chat (#151, ADR-0048) |
| Sessions | Built | Log and summary, both a source (#276); Quillbert drafts a log from the chat, and a summary from the whole log (#277, ADR-0042) |
| Mind map | Built | Records and connections on a board the GM arranges (#304, ADR-0050) |

### MVP focus (2026-12-12)

The product owner narrowed what the MVP milestone delivers next: AI drafting of NPCs,
factions and the world (#164, #166-#168, #215); a players' view (#213, needs an ADR, see
[product-brief.md](product-brief.md) non-goals); adventures and session summaries (#212,
#218, #219); help and guide (#214); custom MCP sources (connections shipped in v1.6.0,
ADR-0031; #157, #196 continue it). The GitHub
milestone **MVP** and label `mvp` are the live list. The combat simulator and the MCP apps
catalog are on hold.

## In scope

### Authentication — Full

Through **Supabase Auth** (GoTrue), the auth bundled with the Supabase stack the deployment
already runs ([ADR-0020](adr/adr-0020-supabase-auth.md)) — the project is tool-first, so
auth is configured, not hand-built.

- Signup, login, logout — Supabase Auth (password hashing is GoTrue's)
- Sessions as Supabase-issued JWTs; the FastAPI backend validates them, mints none
- Google OAuth via Supabase
- Password reset via Supabase
- Every route scoped to the authenticated owner (`BND-003`)

### Shell and navigation — Full

- Login screen with **real authentication** ([ADR-0020](adr/adr-0020-supabase-auth.md)):
  email and password, Google OAuth, and password reset, via Supabase Auth
- Campaign picker with add-campaign modal (image + mandatory system)
- App shell: 72px header, floating nav rail (60px ↔ 236px), AI panel column
- Mobile shell ≤900px: bottom tab bar, More sheet, AI slide-over
- Settings: account fields and connections; no model or provider selector (AC-004)

### Documents — Full

The differentiating capability. Upload → extract → index → retrieve.

- Upload PDF, Markdown, plain text, and DOCX (not legacy .doc)
- Deterministic extraction (PyMuPDF), chunking on paragraph and heading
  boundaries, PostgreSQL full-text **and** vector indexing (ADR-0021)
- Deduplication by `sha256` — the same file uploaded twice is not processed twice
- Scanned pages read with Tesseract OCR (English and Polish); pages too unreliable to cite
  are left out of the index and counted. Without Tesseract installed, a scan waits in
  `awaiting OCR`, not `failed`
- Background processing with live status: `Queued` → `Processing` (%) → `Indexed` / `Failed`
- Document list exactly as designed, including per-item progress
- Hybrid search across a campaign's indexed material — keyword and vector, fused (RRF)

### Assistant — Full

One assistant, no modes ([ADR-0026](adr/adr-0026-one-assistant-claim-provenance.md)).
The safety property moves from the reply to the claim: **every fact cites its source, and
every uncited paragraph is marked as an idea**. A GM must never have to infer whether
something was retrieved or invented.

| Surface | Where | Invention |
|---------|-------|-----------|
| **Quillbert** | Side panel | Facts cite `[Sn]`; ideas (plot fixes, hooks, read-aloud) are uncited and marked "Idea — not from your material" |
| **In character** | Panel, opened from a character | Within one voice; never canon unless saved |

**Memory** is what the GM saves: a reply, or an `open_note_draft` card Quillbert opens,
becomes a Markdown note on the Notes tab of Documents (indexed and cited like any upload), where
the GM reads and edits it ([ADR-0061](adr/adr-0061-notes-are-read-and-edited.md)).
Additions to the GM's per-user style guide are planned (#192). Conversations themselves are never indexed. Replies and notes follow the language
of the GM's question.

Built-in rules: the D&D SRD 5.2 (2024) and an original summary of the Traveller 2e core
mechanics, in the shared vault, wizard-vault, which Quillbert reads over MCP
([ADR-0029](adr/adr-0029-wizard-vault-service.md)). Each system's character sheet is
drafted from those rules and saved by the admin ([ADR-0030](adr/adr-0030-sheet-schemas.md)).


- Chat panel streaming [AG-UI](https://docs.ag-ui.com/) events over SSE ([ADR-0009](adr/adr-0009-ag-ui-protocol.md))
- **Plot analysis and drafting** in the same panel: plot holes, fixes, hooks, read-aloud
- **Saved notes and a per-user style guide** as the assistant's memory
- **In-character chat** entered from a character page, with their portrait in the header;
  each talk is kept on that NPC's Talks tab ([ADR-0051](adr/adr-0051-npc-talks.md), #229)
- Retrieval grounded in the active campaign's indexed chunks, with citations
- LLM Gateway abstracting provider; OpenRouter is the single provider, restricted to a
  zero-retention allowlist; the active model is admin/env config, not a user-facing
  selector ([ADR-0019](adr/adr-0019-openrouter-privacy-routing.md))
- Tool-call indicator chips (the design's green check rows) for every tool that runs
- **Three request shapes** ([ADR-0011](adr/adr-0011-assistant-tools.md)):
  retrieve-and-answer ("what are opportunity attacks?"), fetch-and-transform
  ("summarise last session"), and extract-and-propose ("create an NPC from this module")
- **Proposals, never silent writes.** An extracted entity arrives as a pre-filled form
  citing the chunks each field came from. Nothing is saved until the GM confirms
- A typing indicator. No attach affordance in the composer: files enter through the
  Documents page. Quick-prompt chips are deferred until they can be answered

### Maps — Full

A GM-only reference atlas ([ADR-0032](adr/adr-0032-gm-reference-atlas.md)), added after
v1 shipped. Not a play surface: no tokens, grid, fog of war or player view.

- Any number of maps per campaign; upload and replace the image (ADR-0033)
- Markers placed by click, moved by drag or arrow keys, with title, description, private
  notes, icon and colour
- Free tags on a marker, picked from those already used or typed new; the viewer filters
  by tag
- A marker links to one region, character, faction or other map, and opens it; a linked
  region's summary shows beside the marker's own text
- Quillbert can open a map and fill in a marker's link for the GM to save (ADR-0043)
- Marker titles, tags and descriptions are a campaign source the assistant cites (ADR-0034)

### NPCs, Players, Factions — Full

The design models these as one `Character` entity split by an `isPlayer` flag, plus a
separate `Faction` entity. All support create, read, update, delete, plus portrait upload.

- NPC list with relationship filters (all / ally / enemy / family / professional / neutral)
- Player list and Add Player form
- Faction list and detail, with members and inter-faction relationships
- Character detail: stats, connections, quote, GM notes, disposition
- Generate a portrait from a description and a style; the draft is kept only when the GM
  uses it and saves, and shows "Generated image" in the portrait viewer (ADR-0036). Faction emblems follow (#216)

### Regions and Adventures — Full

The entities a GM needs to *build* a campaign, not only run one.

- **Regions** nested at any scale — realm, settlement, district, site, building. Notable
  places surface on their parent's page so a GM reaches them in one click mid-session
- **Adventures** with premise, GM-private background, hooks tagged by motivation, and
  ordered scenes carrying read-aloud text and private notes
- Scenes tagged by purpose (hook / complication / setback / climax / payoff) so the shape
  of an adventure is readable at a glance
- Quests can belong to an adventure or stand alone

### Quests — Full

- Five-status quest log (available, in progress, completed, failed, inactive)
- Progress counters (`cur` / `max`) with progress bars
- Parent/subquest relationships
- Create, edit, status transitions, reactivate

### Sessions — Full

- Session list, newest first, as date tiles
- Plain-text log and summary side by side (DEC-019)
- Saved text is indexed alongside documents and becomes retrievable material
- Quillbert opens a session, drafts a new log and fills in changes; the GM saves
- A summary drafted from the whole log, each statement tied to its line (AC-012, ADR-0042)

### Mind map

Built ([ADR-0050](adr/adr-0050-mind-map-page.md)). Rendered from stored connections.

- Characters, factions, quests and places as cards the GM moves; the arrangement is kept
- Connections in their kind's colour and words, and the links quests and places hold
- Pick a card to see and change its connections; draw a line to add one
- Search and filters by kind of record and quest status
- Quillbert opens it around a record and fills in changes; the GM saves
- **Deferred:** story blocks for building quests and campaigns (#305); faction members (#150)

## Out of scope for v1

| Item | Why | Revisit when |
|------|-----|--------------|
| **Neo4j / graph database** | The domain is graph-shaped, but the *queries* are not — every one the design asks for is zero or one hop. A graph DB earns its cost on deep traversal, which nothing here does. The argument survives the move to PostgreSQL unchanged. See [ADR-0003 ALT-011](adr/adr-0003-sqlite-single-store.md). | Graph queries exceed 2 hops, or edge counts make the graph endpoint slow |
| **Cross-encoder reranking** | Hybrid retrieval ships in v1 ([ADR-0021](adr/adr-0021-gemini-embeddings-via-openrouter.md)). Reranking is likely the next quality jump, but it puts a second model in the live query path (PRIN-003) and its gain over RRF is unmeasured here. | It beats plain RRF on the evaluation set (ADR-0021 IMP-004) |
| **Dedicated vector database** | `pgvector` sits in the same row and transaction as the chunk text. A separate store reintroduces the multi-store consistency burden for corpus sizes where it is not the bottleneck. | Measured recall or latency problems, not scale anxiety |
| **Multi-agent orchestration** | One assistant with retrieval tools is simpler and easier to evaluate than five agents behind an intent router. | A single agent measurably underperforms on distinct task types |
| **Agent framework (LangChain, Pydantic AI)** | Three or four tools in one bounded loop is not framework territory, and a framework would own prompt assembly — moving the grounding rule out of the Gateway. See [ADR-0011](adr/adr-0011-assistant-tools.md). | Real branching or sub-agents. Reassess Pydantic AI first |
| **Automatic entity extraction on upload** | This is what [ADR-0002](adr/adr-0002-deterministic-extraction.md) forbids: a model in the ingestion path writing unreviewed. A hundred silently created NPCs of uncertain quality is worse than none. | Extraction accuracy is measurable against a fixture corpus |
| **AG-UI beyond streaming, frontend tools and the draft card** | Sub-agent composition, agent steering, and shared-state sync are unused. Streaming, frontend tools and generative-UI draft cards (characters and quests) are adopted ([ADR-0037](adr/adr-0037-ag-ui-frontend-tools.md)). | A second agent, or the UI needs to steer a running one |
| **Local self-hosting** | v1 is hosted-first; proving the product does not require proving a second deployment shape or its setup surface. PostgreSQL stays the single store so this is a deployment recipe, not a rewrite. See [ADR-0018](adr/adr-0018-hosted-first-local-v2.md). | v1 is proven and there is demand to run it fully on a GM's own hardware |
| **Local model provider (Ollama)** | The offline justification depends on local deployment, which is itself deferred. v1 uses OpenRouter restricted to zero-retention backends. See [ADR-0019](adr/adr-0019-openrouter-privacy-routing.md). | Local deployment is promoted, or a fully-offline path is needed |

## Acceptance criteria for v1

The MVP is done when all of the following hold:

- **AC-001** A GM uploads a 400-page PDF; it reaches `Indexed` without manual steps, and
  progress is visible throughout.
- **AC-002** A rules question against indexed material returns a grounded answer citing
  its source chunk.
- **AC-003** Asking about material that was never indexed produces an explicit statement
  that the material does not cover it, in the language of the question, before any idea —
  never a plausible invention presented as fact.
- **AC-004** The model is set by admin/env configuration, not a user-facing control;
  changing it serves the next message from the new model with no code change, and the
  Gateway only ever routes to a zero-retention (non-training) provider on the allowlist.
- **AC-005** Characters, factions, and quests survive a restart (real persistence).
- **AC-006** The mind map renders actual relationships from stored data.
- **AC-007** Every designed screen matches the spec's tokens, spacing, and states at both
  desktop and ≤900px.
- **AC-008** Document processing never blocks the UI.
- **AC-009** A user signs up, logs out, logs back in, and finds their campaigns, through
  Supabase Auth — password hashing and session issuance are Supabase's, not custom code.
- **AC-010** One user cannot read another user's campaigns, characters, or documents —
  verified by test, not by inspection.
- **AC-011** A password reset link works once and expires; requesting a reset for an
  unknown address returns the same response as for a known one.
- **AC-012** "Summarise last session" returns a summary drawn from that session's record,
  not from general knowledge.
- **AC-013** "Create an NPC from this module" produces a **draft form**, not a saved row.
  Nothing appears in the NPC list until the GM confirms.
- **AC-014** Each populated field in a proposal cites the chunk it came from; a field with
  no source is marked as unsourced rather than presented as extracted.
- **AC-015** "Find plot holes and propose fixes" returns cited facts and uncited ideas in
  one reply; every paragraph without a valid citation is visibly marked as an idea, by
  label and icon, not colour alone (ADR-0026).
- **AC-016** No citation is attached to invented text: in the model eval, read-aloud and
  suggested fixes carry no `[Sn]` (ADR-0026 IMP-006).
- **AC-017** Unsaved assistant and in-character output is never indexed. Asking about
  something only invented in a conversation returns the AC-003 statement.
- **AC-020** Saying "yes, go with that" yields an `open_note_draft` card and writes
  nothing. After the GM saves it, the note appears on the Notes tab of Documents, and a
  question in a new conversation cites it. After an edit, it cites the new text.
- **AC-021** A line saved to the style guide changes later drafts in every campaign of
  that GM, and appears in no other user's prompt.
- **AC-022** A question in Polish (or German) over English documents is answered in
  Polish with citations to the English passages; source names keep their original
  spelling.
- **AC-018** A region's page lists its notable children; a region nested three levels deep
  and marked notable is still one click from its parent.
- **AC-019** Read-aloud text and GM notes are visually distinct everywhere both appear.
  Nothing marked GM-private can be surfaced in a read-aloud context.
- **AC-023** A marker keeps its place on the map when the image is replaced with another
  resolution, and its private notes never appear in the document the assistant reads.

## Deliberately unresolved

The design has no screen for these; they need design work before implementation:

- **Upload progress at the moment of upload** — the list shows status, but the
  drag-and-drop / file-picker interaction and its immediate feedback are unspecified.
- **Extraction failure** — no designed state for a PDF that cannot be parsed. v1 needs a
  `Failed` treatment with a retry affordance.
- **Empty states** — no designed empty state for a new campaign with no documents, NPCs,
  factions, or quests. This is the *first* thing a new user sees.
- ~~**Citation presentation**~~ — closed: numbered markers and a source list under the
  bubble ([design/overview.md](design/overview.md), AI panel).
