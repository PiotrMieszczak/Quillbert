# Roadmap

Phases are ordered by dependency and by what de-risks the product earliest. Each has an
**exit gate** — an observable condition, not a checklist of activity.

Phases are not dated. They are sized relative to one another and gated on evidence.

## Status at v1.7.0

| Phase | Status | Notes |
|-------|--------|-------|
| 0 — Foundation | Partial | Apps, tokens, CSS Modules, Vitest, pytest, Playwright on the core loop. No Storybook yet |
| 1 — Authentication and campaigns | Built | |
| 2 — Documents and retrieval | Built | BND-001 is test-enforced |
| 3 — Assistant | Partial | Quillbert profile, citations, ideas, GM MCP sources. Tools, `propose_*`, memory, style guide and in-character are Planned; the ADR-0026 model eval has not run |
| 4 — Campaign entities | Partial | Characters, factions, sheets, maps, quests, regions and sessions Built. Adventures can be drafted, written, checked and upgraded; the overview still shows fixture data |
| 5 — Mind map | Built | #304, ADR-0050 |
| 6 — Hardening | Planned | |

The work being picked next is the GitHub milestone **MVP**, not the phase order below.

## Phase 0 — Foundation

Scaffold both applications and the token system.

- Vite + React 19 + TypeScript (strict) frontend; FastAPI backend
- `tokens.css` transcribed from [design/reference.md](design/reference.md)
- CSS Modules pipeline, no Tailwind ([ADR-0004](adr/adr-0004-css-modules-over-tailwind.md))
- Radix primitives wrapped in `ui/`: Button, Input, Dialog, Tabs, Card, Chip
- Storybook covering each primitive with its designed states
- PostgreSQL schema and migrations from [data-model.md](data-model.md); `docker compose` for local development ([ADR-0018](adr/adr-0018-hosted-first-local-v2.md) retains the recipe; v1 deploys hosted)
- Test harness: Vitest + Testing Library, pytest, Playwright

**Exit gate.** A primitive rendered in Storybook is visually indistinguishable from the
same element in the prototype, and every value it uses comes from a token.

## Phase 1 — Authentication and campaigns

The frame everything else renders inside.

- Real authentication via Supabase Auth ([ADR-0020](adr/adr-0020-supabase-auth.md)): signup,
  login, logout, Google OAuth, password reset — configured, the backend validating Supabase JWTs
- Login screen built as designed, including the Google button and "Forgot?" link
- Campaign picker, campaign cards, add-campaign modal with mandatory system
- Workspace shell: header, floating nav rail with hover/pin, AI panel column
- Mobile shell: bottom tab bar, More sheet, slide-over panel, `mob` behaviour switch
- Routing `/login`, `/campaigns`, `/library`, `/settings/:tab`, `/c/:campaignId/:view/:id` ([ADR-0052](adr/adr-0052-page-addresses.md))
- Campaign CRUD end to end

**Exit gate.** AC-009, AC-010, and AC-011 — a user signs up, logs out, logs back in, and
finds their campaigns; one user provably cannot read another's data; a reset link works
once and expires. The shell matches the design at desktop and ≤900px, including rail
expansion and panel defaults per viewport.

## Phase 2 — Documents and retrieval

The differentiator. Everything downstream depends on this being trustworthy.

- Upload (PDF, Markdown, text, DOCX) with the missing interaction designed first
- Deterministic extraction, chunking with headings and page spans
  ([ADR-0002](adr/adr-0002-deterministic-extraction.md))
- Background worker with real per-page progress
- Hybrid search: `tsvector` + `pgvector`, RRF fusion, relevance floor ([ADR-0021](adr/adr-0021-gemini-embeddings-via-openrouter.md))
- Chunk embedding at ingestion; `sha256` deduplication; scanned-page detection
- Documents view with live status, progress bars, and a `Failed` state with retry
- Structural test asserting `ingestion/` cannot import `gateway/` (BND-001)

**Exit gate.** AC-001 and AC-008 — a 400-page PDF reaches `Indexed` unattended with
visible progress, and the UI stays responsive throughout. Search returns the right chunk
for a known question against a fixture corpus.

## Phase 3 — Assistant

Retrieval becomes conversation.

- LLM Gateway with OpenRouter behind one interface, routing only to a zero-retention
  allowlist ([ADR-0019](adr/adr-0019-openrouter-privacy-routing.md))
- Grounded prompting: retrieved context, refusal when context is insufficient
  ([assistant-prompts.md](assistant-prompts.md))
- AG-UI event streaming over SSE ([ADR-0009](adr/adr-0009-ag-ui-protocol.md)); citations as a namespaced `dm.citation` custom event
- AI panel: bubbles, tool chips, streaming cursor, typing dots, composer (quick prompts deferred)
- Active model set by admin/env config (no user-facing picker); routing restricted to the zero-retention allowlist, enforced fail-closed
- Citation rendering — numbered markers plus a source list (design gap closed)
- The tool loop: search, session fetch, entity fetch, and `propose_*`
  ([ADR-0011](adr/adr-0011-assistant-tools.md)), bounded and hand-written
- Proposal form in chat — an editable, source-cited draft. Blocked on the design gap
- **Quillbert, slice 1**: a real Research chat over uploaded documents with citations,
  proper AG-UI on both ends (the `ag-ui-protocol` encoder on the server, `@ag-ui/client` in
  the panel), and the panel cleanup (Quillbert title, intro, no attach button, no chips)
  ([ADR-0024](adr/adr-0024-quillbert-prompt-profiles.md))
- **Quillbert, slice 2**: one profile with cited facts and marked ideas, plot analysis in
  the panel, replies in the GM's language, and the OpenRouter settings fix
  (`require_parameters`, `session_id`, reasoning budget)
  ([ADR-0026](adr/adr-0026-one-assistant-claim-provenance.md)). Gated on the model eval in
  [assistant-prompts.md](assistant-prompts.md#model-choice)
- **Quillbert, slice 3**: memory. Notes saved from the chat, and their page, are built
  ([ADR-0060](adr/adr-0060-saving-a-note-from-the-chat.md), [ADR-0061](adr/adr-0061-notes-are-read-and-edited.md)); the per-user style guide (#192) is not
- **Layered knowledge**: GM library ([ADR-0027](adr/adr-0027-layered-knowledge-admin-vault.md),
  epic #99), and the shared vault (rules, craft, templates) as its own service,
  `wizard-vault`, read over MCP ([ADR-0029](adr/adr-0029-wizard-vault-service.md), #125)
- **Character sheets**: per-system sheets drafted from the vault's rules and saved by the
  admin; NPC and Player pages render and validate stats from them
  ([ADR-0030](adr/adr-0030-sheet-schemas.md), #126, #107, #110)
- **Safety without surveillance**: limits, metadata overview, flag-only moderation, Terms
  and privacy policy before public sign-up
  ([ADR-0028](adr/adr-0028-safety-without-surveillance.md))
- **Adventure Creator page**, the same assistant beside an editor, output via proposals —
  in [design/overview.md](design/overview.md), for drafts too large for the panel
- **In-character mode** opened from a character, with the panel restyled as that NPC
  ([ADR-0012](adr/adr-0012-two-ai-modes.md))

**Exit gate.** AC-002, AC-003, AC-004, AC-012, AC-013, AC-014, AC-015, AC-016, AC-020,
AC-021, AC-022 — grounded answers with visible citations, explicit refusal on unindexed
topics, ideas marked and never cited, the configured model enforced against the
zero-retention allowlist, session summaries drawn from records, drafts rather than saved
rows (entities and memory notes), and the same behaviour in Polish and German. Refusal
and cited-invention rates are measured against a question set, not assumed.

## Phase 4 — Campaign entities

The session-running surface.

- Characters: NPC list with relationship filters, party list, Add Player, detail views,
  portrait upload
- Factions: list, detail, membership, inter-faction relationships
- Maps: a reference atlas with markers, tags and links
  ([ADR-0032](adr/adr-0032-gm-reference-atlas.md), #176)
- Quests: five status tabs, progress, subquests, transitions, reactivate
- Sessions: list, plain-text log and summary, indexing of both
- Regions: nested tree, notable children surfaced on the parent page
- Adventures: premise, background, hooks, scenes with read-aloud and GM notes, cast
- Overview: hero, stat grid, recent activity — driven by real counts

**Exit gate.** AC-005 — all entities persist across restart, and every list, detail, and
form matches the design at both breakpoints.

## Phase 5 — Mind map

After the records, because it renders relationships the earlier phases create.

- Free board over real records and connections, with the GM's arrangement kept
- Relationship-coloured lines with legend
- Search, filters, and focus on one record
- Adding and changing connections; click through to the record

**Exit gate.** AC-006 — the map renders stored relationships, not fixtures, and
*Open page* on a card reaches the correct record.

## Phase 6 — Hardening

- Empty states for every collection (design gap — must be closed)
- Accessibility pass: focus order, keyboard navigation, contrast, 44px touch targets
- Performance: interactions under 300ms (PRIN-003)
- End-to-end Playwright coverage of the core loop (Built, ADR-0059), then of every page and Quillbert tool (#344)
- Error handling: failed uploads, unreachable provider, corrupt files

**Exit gate.** AC-007 plus the full acceptance list in
[mvp-scope.md](mvp-scope.md#acceptance-criteria-for-v1) passing.

## Sequencing rationale

**Why documents before entities.** Retrieval is the risky, differentiating part. If
grounded answers cannot be made trustworthy, that should be discovered in Phase 2 — not
after building five CRUD screens. Manual entity entry is well-understood work with
minimal risk; it can wait.

**Why the map comes after the records.** It visualises relationships that Phase 4 creates. Building it
earlier means building it against fixtures, then rebuilding it against real data.

**Why design gaps block phases.** Four interactions are unspecified
([design/overview.md](design/overview.md#gaps-requiring-design)). Each blocks the phase
that needs it: upload and failure states block Phase 2, citation rendering blocks
Phase 3, and empty states block Phase 6. Building a guess and reworking it later costs
more than a short design pass.

## Deferred work

Items in [mvp-scope.md](mvp-scope.md#out-of-scope-for-v1) each carry a revisit trigger.
None is scheduled. They become candidates only when their trigger is observed — in
particular, a graph database waits on measured query cost. Vector search is no longer
deferred: it ships in Phase 2 alongside keyword search
([ADR-0021](adr/adr-0021-gemini-embeddings-via-openrouter.md)).
