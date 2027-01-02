# Architectural Decision Records

Decisions that constrain implementation live here, not scattered through prose. If a
choice would surprise a new contributor, or if someone might reasonably undo it without
knowing why it was made, it belongs in an ADR.

## Index

| ADR | Title | Status |
|-----|-------|--------|
| [0001](adr-0001-react-vite-spa.md) | React + Vite SPA with FastAPI backend | Accepted |
| [0002](adr-0002-deterministic-extraction.md) | Deterministic document extraction, no LLM in the ingestion path | Accepted |
| [0003](adr-0003-sqlite-single-store.md) | SQLite as the single data store; no graph database in v1 | Superseded |
| [0004](adr-0004-css-modules-over-tailwind.md) | CSS Modules over design tokens; Tailwind excluded | Accepted |
| [0005](adr-0005-fts5-before-vectors.md) | FTS5 keyword retrieval before semantic search | Superseded |
| [0006](adr-0006-llm-gateway.md) | Centralized LLM Gateway with runtime provider switching | Superseded |
| [0007](adr-0007-local-profile-auth.md) | Local profile in v1; Supabase Auth when hosting arrives | Superseded |
| [0008](adr-0008-own-auth-v1.md) | Build authentication by hand in v1 | Superseded |
| [0009](adr-0009-ag-ui-protocol.md) | AG-UI protocol for assistant streaming | Accepted |
| [0010](adr-0010-no-agent-framework.md) | No agent framework; own the assistant loop | Superseded |
| [0011](adr-0011-assistant-tools.md) | Assistant tools, and writes go through a proposal | Accepted |
| [0012](adr-0012-two-ai-modes.md) | Two AI modes — Research and Creative — plus in-character roleplay | Accepted; modes replaced by [0026](adr-0026-one-assistant-claim-provenance.md), in-character stands |
| [0013](adr-0013-postgres-for-local-and-hosted.md) | PostgreSQL as the single store for local and hosted | Superseded |
| [0014](adr-0014-hybrid-retrieval.md) | Hybrid keyword + vector retrieval with embedded chunks | Superseded |
| [0015](adr-0015-frontend-api-contract.md) | Generated API types and a frontend adapter layer | Accepted |
| [0016](adr-0016-voyage-embeddings.md) | Hybrid retrieval with one fixed hosted embedding model (Voyage) | Superseded |
| [0017](adr-0017-import-sources.md) | Google Drive as an import source; storage chosen per deployment | Accepted |
| [0018](adr-0018-hosted-first-local-v2.md) | Hosted-first MVP; local deployment deferred to v2 | Accepted |
| [0019](adr-0019-openrouter-privacy-routing.md) | OpenRouter as the single provider, zero-retention allowlist | Accepted |
| [0020](adr-0020-supabase-auth.md) | Supabase Auth in v1; the project is tool-first | Accepted |
| [0021](adr-0021-gemini-embeddings-via-openrouter.md) | Hybrid retrieval with Gemini Embedding 2, reached through OpenRouter | Accepted |
| [0022](adr-0022-jev-after-chat-prototype.md) | Jev judges Research answers after the chat prototype; the GM keeps the mode | Superseded |
| [0023](adr-0023-system-rules-library.md) | Open rules references ship as a shared system library | Superseded |
| [0024](adr-0024-quillbert-prompt-profiles.md) | Quillbert prompt profiles, stamped by hash, traced on the message | Accepted; the profile split replaced by [0026](adr-0026-one-assistant-claim-provenance.md), hash stamping stands |
| [0025](adr-0025-jev-routes-intent.md) | One composer; Jev routes each message, and every reply shows its mode | Superseded |
| [0026](adr-0026-one-assistant-claim-provenance.md) | One assistant; provenance per claim; memory is what the GM saves | Accepted; the `propose_memory` tool replaced by [0060](adr-0060-saving-a-note-from-the-chat.md) |
| [0027](adr-0027-layered-knowledge-admin-vault.md) | Layered knowledge: an admin vault, a GM library, and the campaign | Accepted; the vault layer replaced by [0029](adr-0029-wizard-vault-service.md) |
| [0028](adr-0028-safety-without-surveillance.md) | Safety without surveillance | Accepted |
| [0029](adr-0029-wizard-vault-service.md) | The shared vault is wizard-vault, a separate service read over MCP | Accepted; its transport replaced by [0031](adr-0031-gm-connected-sources.md). Not wired yet |
| [0030](adr-0030-sheet-schemas.md) | Character sheets per system, drafted from the vault's rules and saved by the admin | Accepted |
| [0031](adr-0031-gm-connected-sources.md) | A GM connects read-only knowledge sources over MCP | Accepted |
| [0032](adr-0032-gm-reference-atlas.md) | A GM reference atlas; maps narrow the virtual-tabletop non-goal | Accepted |
| [0033](adr-0033-map-image-and-rendering.md) | A map image is stored as uploaded and rendered as one image | Accepted |
| [0034](adr-0034-marker-text-as-source.md) | Saved marker text is a campaign source | Accepted |
| [0035](adr-0035-assistant-picks-sources.md) | The assistant picks which connected sources to ask | Accepted |
| [0036](adr-0036-generated-images-through-gateway.md) | Generated images go through the Gateway and are drafts | Accepted |
| [0037](adr-0037-ag-ui-frontend-tools.md) | AG-UI frontend tools; a draft shows as a card in the chat | Accepted |
| [0038](adr-0038-combat-forecasting-prep-tool.md) | Combat forecasting is a GM prep tool; it narrows two non-goals | Accepted |
| [0039](adr-0039-combat-engine-python-server.md) | The combat engine runs in Python on the server | Accepted |
| [0040](adr-0040-crucible-ag-ui-tools.md) | Quillbert drives Crucible over AG-UI and reads its view as context | Accepted |
| [0041](adr-0041-combat-rules-packs.md) | One combat loop, a rules pack per system, each with its own stat block | Accepted |
| [0042](adr-0042-session-summary-from-whole-log.md) | A session's summary is drafted from its whole log | Accepted |
| [0043](adr-0043-map-ag-ui-tools.md) | Quillbert opens maps and fills in a marker's link | Accepted |
| [0044](adr-0044-crucible-reads-sheets.md) | Crucible reads sheets in the GM's language and says what it could not read | Accepted |
| [0045](adr-0045-stale-forecast-in-view.md) | The Crucible view sends an out-of-date forecast, marked | Accepted |
| [0046](adr-0046-screen-awareness.md) | Quillbert knows the open page and record, read by the server from an id | Accepted |
| [0047](adr-0047-crucible-spellcasting.md) | Crucible casts from the SRD's own figures, by slot, with one concentration | Accepted |
| [0048](adr-0048-record-connections.md) | Connections between any two records, stored once, changed by the GM | Accepted |
| [0049](adr-0049-encounter-difficulty.md) | Quillbert sizes a fight by the SRD budget, and the GM's own rule wins | Accepted |
| [0050](adr-0050-mind-map-page.md) | The mind map is a free board that reads connections and stores only places | Accepted |
| [0051](adr-0051-npc-talks.md) | The GM talks with an NPC in character, in a talk kept with that NPC | Accepted |
| [0052](adr-0052-page-addresses.md) | Every page has an address, and an address gives no access | Accepted |
| [0053](adr-0053-adventure-review.md) | An uploaded adventure is checked whole, in a call of its own, and every finding is quoted | Accepted |
| [0054](adr-0054-written-adventures.md) | A written adventure is saved whole, and is cited as a plan until it is played | Accepted |
| [0055](adr-0055-adventure-draft-in-one-call.md) | A new adventure is drafted as one outline, in one call, on one card | Accepted, decision 1 replaced by 0056 |
| [0056](adr-0056-questions-before-an-adventure.md) | A bare ask for an adventure is answered with questions, and the draft tool waits | Accepted |
| [0057](adr-0057-upgrading-a-checked-adventure.md) | A checked adventure is made editable in one call that keeps the file and the fixes apart | Accepted |
| [0058](adr-0058-second-reading-of-a-rewrite.md) | Quillbert reads an upgraded adventure again before the game master sees it | Accepted |
| [0059](adr-0059-end-to-end-tests.md) | End-to-end tests drive the real app with a scripted model | Accepted |
| [0060](adr-0060-saving-a-note-from-the-chat.md) | A note from the chat is one editable card, saved as an ordinary upload | Accepted; "no new endpoint" replaced by [0061](adr-0061-notes-are-read-and-edited.md) |
| [0061](adr-0061-notes-are-read-and-edited.md) | A saved note is read and edited on its own page, and an edit replaces it | Accepted |

## Format

Records follow the structure documented in the `adr` plugin
(see the `llm_utils` marketplace):

- YAML frontmatter: `title`, `status`, `date`, `authors`, `tags`, `supersedes`,
  `superseded_by`
- Sections: Status, Context, Decision, Consequences (positive and negative),
  Alternatives Considered, Implementation Notes, References
- **Coded bullets** — `CON-001`, `POS-001`, `NEG-001`, `ALT-001`, `IMP-001`, `REF-001`.
  Stable identifiers let later records cite a specific point precisely
  ("supersedes ADR-0005 NEG-001") and make records greppable.

Filename convention: `adr-NNNN-[title-slug].md`, sequential four-digit numbering.

## Status values

| Status | Meaning |
|--------|---------|
| **Proposed** | Under discussion; not yet binding |
| **Accepted** | In force; implementation should follow it |
| **Rejected** | Considered and declined; kept so it is not re-litigated |
| **Superseded** | Replaced by a later ADR, named in `superseded_by` |
| **Deprecated** | No longer applies, with no direct replacement |

Records are immutable once accepted. A changed decision means a **new ADR** that
supersedes the old one — the history of why is as valuable as the current state.

**Partly replaced** records stay Accepted in their own files, because only part of the
decision moved. The index names what replaced which part; read both.

**Accepted is not built.** An Accepted ADR binds the code that implements it; it does not
mean that code exists. Unbuilt at v1.7.0: 0011's tools and proposals, 0012's in-character
mode, 0017's Google Drive import, 0028's limits, Terms and privacy pages, 0029's vault
connection. [mvp-scope.md](../mvp-scope.md#status-at-v170) tracks what runs.

**Numbering.** Take the next free number across open branches and PRs, not only `main`:
`git ls-remote origin` and grep `docs/adr/` on each open branch before naming a file.

## Decision themes in this set

Two threads run through these records and are worth reading together:

**Where AI is and is not used.** [ADR-0002](adr-0002-deterministic-extraction.md) bars
models from ingestion; [ADR-0019](adr-0019-openrouter-privacy-routing.md) (replacing
ADR-0006) confines them to a single gateway at query time, routed only to zero-retention
endpoints. Both are enforced by architectural tests rather than convention,
because both erode the first time someone adds "just one small call".

**The same question, asked twice, with different facts.**
[ADR-0010](adr-0010-no-agent-framework.md) rejected an agent framework given one read-only
tool; [ADR-0011](adr-0011-assistant-tools.md) re-made the case once the assistant gained
several tools and a write. The answer held, but the reasoning had to be redone rather than
assumed — which is what supersession is for. An ADR that quietly read as though "no
framework" were self-evident would hide that it was a close call the second time.

**A superseded record is kept, not deleted.** [ADR-0007](adr-0007-local-profile-auth.md)
deferred authentication to a managed provider; [ADR-0008](adr-0008-own-auth-v1.md) reverses
it once the project's purpose is stated as learning, not shipping. Both are correct under
their own premises, and keeping the first shows *what changed* — the premise, not the
analysis. That is the whole reason accepted records are immutable.

**Deferral with a trigger, not deferral by silence.**
[ADR-0003](adr-0003-sqlite-single-store.md) and
[ADR-0005](adr-0005-fts5-before-vectors.md) each declined infrastructure that earlier
planning treated as given — a graph database and a vector store. Neither was rejected
outright; each named the measurement that would justify revisiting.

**And a trigger that actually fired.** Both were superseded together by
[ADR-0013](adr-0013-postgres-for-local-and-hosted.md) and
[ADR-0014](adr-0014-hybrid-retrieval.md) — not because the analysis was wrong, but because
ADR-0003 ALT-004 named its own revisit condition ("if the product ever becomes hosted or
multi-user") and the product's target changed to include hosting. The premise moved, the
reasoning held, and the conclusion inverted. That is the same shape as 0007 → 0008.

**The same shape, a third time.** [ADR-0018](adr-0018-hosted-first-local-v2.md) and
[ADR-0019](adr-0019-openrouter-privacy-routing.md) moved the premise again: the MVP is now
hosted-first, so 0013's co-equal-deployment framing and 0006's offline-capable provider set
no longer fit v1. In both the earlier conclusion is *retained, not reversed* — PostgreSQL
stays the store (0018), the Gateway stays the one interface (0019) — and only the scope
around it narrows. 0006 ALT-004 named its own revisit ("if the provider count grows
substantially"); a privacy allowlist across several backends is that growth, met by one
OpenRouter integration.

**Modes, tried and removed.** [ADR-0012](adr-0012-two-ai-modes.md) split the assistant into
Research and Creative; [ADR-0022](adr-0022-jev-after-chat-prototype.md) and
[ADR-0025](adr-0025-jev-routes-intent.md) tried a judge, then a router, to pick the mode.
[ADR-0026](adr-0026-one-assistant-claim-provenance.md) replaced all three: one assistant,
and the safety property moves from the reply to the claim (cited fact or marked idea). A
request for a "critique mode" or a per-task model router reopens that decision, so it
needs a new ADR, not a setting.

**Where knowledge comes from.** [ADR-0027](adr-0027-layered-knowledge-admin-vault.md)
layered an admin vault, a GM library and the campaign;
[ADR-0029](adr-0029-wizard-vault-service.md) moved the vault into a separate service, and
[ADR-0031](adr-0031-gm-connected-sources.md) generalised its transport so a GM can connect
their own read-only MCP sources. Each step kept the rule of ADR-0002 and ADR-0026: only what
a GM saves or uploads becomes a source.

**Maps without a tabletop.** [ADR-0032](adr-0032-gm-reference-atlas.md) narrowed the
"not a virtual tabletop" non-goal to allow a GM-only atlas;
[ADR-0033](adr-0033-map-image-and-rendering.md) and
[ADR-0034](adr-0034-marker-text-as-source.md) settle the image and make saved marker text
a citable source.
