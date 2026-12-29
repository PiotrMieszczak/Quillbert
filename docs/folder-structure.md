# Folder Structure

How the two applications are organised on disk, and the dependency rules that keep those
boundaries real.

- **Backend** — hexagonal architecture (ports and adapters). Every outside dependency,
  storage included, sits behind a port the domain owns.
- **Frontend** — a domain-oriented split. Bounded contexts with published interfaces, and
  a thin tactical layer where the client holds genuine rules.

The two apps share no code, but they share one idea: volatile things at the edge, stable
things at the centre, every dependency pointing inward.

## At a glance

The same shape as a diagram. Both applications, and the one dependency rule they share.

```mermaid
flowchart TB
    subgraph BE["BACKEND — hexagonal (ports & adapters)"]
        direction TB
        EP["entrypoints/<br/>http · worker<br/><i>transport only</i>"]
        APP["application/<br/>use cases<br/><i>never imports an adapter</i>"]
        PORTS["ports/<br/>repositories · search · llm<br/>extraction · files · clock"]
        DOM["domain/<br/>entities · value objects · invariants<br/><i>pure — no I/O, no framework</i>"]
        ADP["adapters/<br/>persistence: sqlalchemy + memory<br/>llm: openrouter · fake<br/>extraction: pymupdf · text · ocr<br/>mcp: client + address guard"]
        COMP["composition.py<br/><i>the ONLY module wiring<br/>ports to adapters</i>"]

        EP --> APP
        APP --> PORTS
        ADP --> PORTS
        APP --> DOM
        PORTS --> DOM
        ADP --> DOM
        COMP -.->|wires| ADP
        COMP -.->|wires| APP
    end

    subgraph FE["FRONTEND — domain-oriented split"]
        direction TB
        FAPP["app/<br/>router · providers · shell"]
        SCR["screens/<br/>login · campaigns · workspace<br/><i>compose domains, own no logic</i>"]
        DOMS["domains/<br/>auth · campaign · cast · maps<br/>quests · regions · sessions · crucible · adventure · library · assistant<br/><b>index.ts = public API</b>"]
        UI["ui/<br/>primitives · components<br/><i>knows no domain</i>"]
        LIB["lib/<br/>http client · SSE reader · utils"]

        FAPP --> SCR
        SCR --> DOMS
        SCR --> UI
        DOMS --> UI
        DOMS --> LIB
        UI --> LIB
    end

    RULE["<b>The rule, both sides:</b> dependencies point inward.<br/>A domain is imported only through its index.ts.<br/>Backend enforced by import-linter · frontend rules see Enforcement"]

    BE -.-> RULE
    FE -.-> RULE

    style DOM fill:#adf0c7,stroke:#087429,color:#000
    style PORTS fill:#fff6b6,stroke:#af7e02,color:#000
    style ADP fill:#dedaff,stroke:#6631d7,color:#000
    style COMP fill:#f8d3af,stroke:#9b4a07,color:#000
    style DOMS fill:#adf0c7,stroke:#087429,color:#000
    style UI fill:#c6dcff,stroke:#305bab,color:#000
    style RULE fill:#e7e7e7,stroke:#595959,color:#000
```

This block is also what the [architecture board](https://miro.com/app/board/uXjVHrcVIJQ=/)
renders — Miro imports it directly via **Diagram → Mermaid**, so the board and this file
stay the same drawing rather than two that drift apart.

## Backend

What exists at v1.7.0. Contexts marked *(planned)* follow the same shape when they land.

```
backend/
├── app/
│   ├── domain/                    # The hexagon's interior. Pure. Zero I/O, zero framework.
│   │   ├── campaigns/             # Campaign, System, campaign image rules
│   │   ├── cast/                  # Character, Faction
│   │   ├── sheets/                # per-system sheet model (ADR-0030)
│   │   ├── maps/                  # Map, Marker (ADR-0032)
│   │   ├── quests/                # Quest (#249)
│   │   ├── regions/               # Region (#250)
│   │   ├── relationships/         # Edge: a connection between two records (ADR-0048)
│   │   ├── combat/                # Crucible's engine: dice, rules packs, fights, forecasts (ADR-0038)
│   │   ├── documents/             # Document, Chunk, chunking, file rules, review.py (ADR-0053), rewrite.py (ADR-0057)
│   │   ├── assistant/             # Conversation, Message, Citation
│   │   ├── connections/           # a GM's MCP server (ADR-0031)
│   │   ├── shared/                # domain errors
│   │   ├── sessions/              # GameSession, its source text (#276)
│   │   └── adventures/            # Adventure, Hook, Scene, their source text (ADR-0054)
│   │
│   ├── ports/                     # Interfaces the domain declares. No implementations.
│   │   ├── repositories.py        # one protocol per aggregate
│   │   ├── search.py              # ChunkSearch — hybrid retrieval
│   │   ├── llm.py                 # the Gateway's chat interface
│   │   ├── embeddings.py          # the embedder
│   │   ├── extraction.py          # bytes → pages
│   │   ├── files.py               # FileStore — put(), get(), delete()
│   │   ├── mcp.py                 # McpClient — a GM's read-only source (ADR-0031)
│   │   ├── secrets.py             # sealing GMs' MCP tokens
│   │   ├── auth.py                # token verification
│   │   └── clock.py               # time is an injected dependency
│   │
│   ├── application/               # Use cases. One class or function per operation.
│   │   ├── campaigns/             # create, get, list, campaign image
│   │   ├── cast/                  # characters, factions, portraits
│   │   ├── sheets/
│   │   ├── maps/                  # atlas.py: maps and markers
│   │   ├── relationships/         # connections between records (ADR-0048)
│   │   ├── crucible/              # encounters, forecasts and replays (#259)
│   │   ├── sessions/              # played sessions: list, create, update, delete (#276)
│   │   ├── documents/             # upload, ingest, list, get, delete, review; generated_source.py
│   │   ├── assistant/             # run_turn.py (the turn), external.py (MCP sources)
│   │   ├── connections/           # MCP server use cases, test rate limit
│   │   └── dto.py                 # command/result shapes crossing the boundary
│   │
│   ├── adapters/                  # The outside world. Implementations of ports.
│   │   ├── persistence/
│   │   │   ├── sqlalchemy/
│   │   │   │   ├── tables.py      # PostgreSQL schema — mapped to domain, not equal to it
│   │   │   │   ├── mappers.py     # row ↔ entity translation
│   │   │   │   ├── repositories/  # one per repository port; chunk_search.py is hybrid retrieval
│   │   │   │   └── migrations/
│   │   │   └── memory/            # in-memory repos — the fast test double
│   │   ├── llm/                   # the Gateway (BND-002)
│   │   │   ├── openrouter.py      # chat; the only file calling OpenRouter chat
│   │   │   ├── openrouter_embedder.py
│   │   │   ├── prompts/quillbert.py  # the one profile (ADR-0026)
│   │   │   └── fake.py, fake_embedder.py  # used when OPEN_ROUTER_API_KEY is unset
│   │   ├── extraction/
│   │   │   ├── pymupdf.py         # PDF pages, headings by font size
│   │   │   ├── ocr.py             # Tesseract, per-word confidence
│   │   │   └── text.py            # Markdown, text, DOCX (stdlib)
│   │   ├── mcp/
│   │   │   ├── client.py          # streamable HTTP: initialize, tools/list, tools/call
│   │   │   └── address_guard.py   # HTTPS, public addresses only, pinned to the checked IP
│   │   ├── files/local_disk.py    # the only FileStore today (R2 is planned, deployment.md)
│   │   ├── secrets/fernet.py
│   │   ├── auth/                  # Supabase JWT; deny-all when unconfigured
│   │   └── clock/
│   │
│   ├── entrypoints/               # Driving adapters. Transport, nothing else.
│   │   ├── http/
│   │   │   ├── routers/           # one per resource
│   │   │   ├── schemas/           # Pydantic — wire shapes, never domain types
│   │   │   ├── streaming.py       # SSE event emission
│   │   │   └── errors.py          # domain error → HTTP status
│   │   └── worker/                # background ingestion runner
│   │
│   ├── composition.py             # the ONLY module wiring ports to adapters
│   └── config.py
│
├── tests/
│   ├── domain/                    # pure unit tests, no doubles needed
│   ├── application/               # use cases against in-memory adapters
│   ├── adapters/                  # contract tests — every adapter, same suite
│   ├── entrypoints/               # HTTP integration
│   └── architecture/              # the dependency rules, executable
└── pyproject.toml
```

### The dependency rule

Everything points inward. The domain knows nothing about the world.

```
entrypoints ──┐
              ├──→ application ──→ ports ←── adapters
              │         │            ↑
              └─────────┴──→ domain ─┘
```

| Layer | May import | May **not** import |
|-------|-----------|-------------------|
| `domain` | stdlib only | everything else in `app` |
| `ports` | `domain` | `application`, `adapters`, `entrypoints` |
| `application` | `domain`, `ports` | `adapters`, `entrypoints` |
| `adapters` | `domain`, `ports` | `application`, `entrypoints`, other adapters |
| `entrypoints` | `application`, `domain` | `adapters` |
| `composition` | everything | — |

Two consequences worth stating plainly:

**`application` never imports `adapters`.** A use case receives a `CampaignRepo`, not a
`SqlAlchemyCampaignRepo`. It cannot know which it got, which is what makes it testable
without a database.

**`entrypoints` never imports `adapters` either.** The router asks for a use case;
`composition.py` decided months ago what that use case is holding. Only one file in the
codebase names both sides of a port.

### Ports, and the ones that matter

| Port | Real implementations | What it buys |
|------|---------------------|--------------|
| `repositories` | SQLAlchemy, in-memory | Domain tests run with no database at all |
| `search` | Hybrid (tsvector + pgvector), in-memory | Fusion strategy and relevance floor swap without touching callers |
| `llm` | OpenRouter, fake | Provider is configuration; tests are deterministic |
| `extraction` | PyMuPDF, Tesseract OCR, stdlib text/DOCX | A second parser is a new file, not a refactor |
| `files` | local disk, object store | The hosted file provider is a deployment choice, not a schema one |
| `clock` | system, frozen | Time-dependent behaviour is testable without sleeping |

Storage behind a port has a cost worth naming: the schema in `tables.py` is no longer the
domain model, so `mappers.py` must translate. That is the price of the domain not knowing
SQL exists. What it buys is the in-memory repository — the whole `application` test suite
runs in milliseconds against real use cases, and the SQLAlchemy adapter is verified once by
the shared contract suite rather than re-tested through every feature.

**Contract tests are what keep ports honest.** One suite per port, run against every
implementation. If the in-memory repo and the SQLAlchemy repo both pass the same tests,
swapping them cannot change behaviour — and a test double that drifts from the real thing
stops being a useful double.

### The aggregate boundary

`Adventure` is the one context with rules worth defending, so it is a proper aggregate:

- Scenes, beats, and read-aloud text are reached **through** the Adventure root, never
  loaded independently
- Read-aloud text and GM notes are two named fields, and `domain/adventures/source.py` is the
  one place that decides what Quillbert may read. A test keeps the notes out of it
- Clues (planned) are their own aggregate, referenced by id. A clue can surface in several scenes,
  so owning it inside one would be the single point of failure the three-clue rule exists
  to prevent
- `AdventureRepo.add()` and `update()` persist the whole aggregate in one transaction

Elsewhere, entities are simpler and the aggregate machinery would be ceremony. Use it
where invariants exist; do not spread it evenly for symmetry.

## Frontend

```
frontend/
├── src/
│   ├── app/                       # composition root
│   │   ├── routes.tsx             # every address and what it shows (ADR-0052)
│   │   ├── pages.tsx              # sign-in gate, and the pages outside a campaign
│   │   ├── CampaignRoute.tsx      # /c/:campaignId/:view/:id, the shell around one page
│   │   ├── leaving.ts             # the guard for unsaved writing
│   │   └── shell/                 # one folder per piece; index.ts is the import
│   │       ├── Header/
│   │       ├── NavRail/
│   │       ├── PanelResizer/
│   │       ├── TabBar/
│   │       ├── WorkspaceShell/
│   │       ├── navItems.ts
│   │       ├── store.ts
│   │       └── index.ts
│   │
│   ├── domains/                   # bounded contexts. The unit of ownership.
│   │   ├── campaign/
│   │   │   ├── model/             # types, value objects, pure derivations
│   │   │   ├── api/               # the domain's edge to the backend
│   │   │   │   ├── endpoints.ts   # requests; DTOs in, DTOs out
│   │   │   │   ├── adapters.ts    # pure DTO ⇄ model functions (ADR-0015)
│   │   │   │   └── use*.ts        # query hooks; return models only
│   │   │   ├── components/        # one folder per component + barrel
│   │   │   │   ├── ActivityList/
│   │   │   │   ├── StatGrid/
│   │   │   │   └── index.ts
│   │   │   ├── store.ts           # Zustand slice, if needed
│   │   │   └── index.ts           # PUBLIC API — the only legal import path
│   │   ├── auth/                  # sign-in, session store
│   │   ├── cast/
│   │   ├── maps/                  # the campaign atlas (ADR-0032)
│   │   ├── quests/                # the quest log (#249)
│   │   ├── regions/               # places, the tree, Notable here (#250)
│   │   ├── relationships/         # connections, their chat card (ADR-0048), the mind map (ADR-0050)
│   │   ├── crucible/              # encounters, the fight field, replays (#259)
│   │   ├── sessions/              # session log and summary, chat cards (#276)
│   │   ├── library/
│   │   ├── assistant/
│   │   ├── version/               # the running version, the reload hint (#330)
│   │   ├── world/                 # (planned)
│   │   └── adventure/             # writing adventures (ADR-0054), checking uploaded ones (ADR-0053)
│   │       ├── model/
│   │       │   ├── written.ts          # an adventure, starting layouts
│   │       │   ├── desk.ts             # what is being written, and which of it is Quillbert's idea
│   │       │   └── editFromChat.ts     # Quillbert's changes to the form
│   │       ├── api/
│   │       ├── components/
│   │       └── index.ts
│   │
│   ├── screens/                   # routed pages. Compose domains, own no logic.
│   ├── ui/                        # design-system primitives. Knows no domain.
│   │   ├── primitives/            # Radix wrappers
│   │   └── components/            # one folder per primitive + barrel
│   │       ├── Card/
│   │       │   ├── Card.tsx
│   │       │   ├── Card.module.css
│   │       │   └── index.ts
│   │       └── index.ts
│   ├── styles/                    # tokens.css, reset, global
│   └── lib/                       # http client, SSE reader, hooks, utils
│       ├── place.ts               # going to a page or record by its address
│       ├── PlaceLink.tsx          # a link to one
│       └── api/                   # schema.d.ts generated from openapi.json; typed client
│
├── tests/
│   ├── e2e/
│   └── architecture/
└── vite.config.ts
```

### The import rule

> **A domain may only be imported through its `index.ts`.**
> `domains/cast` may import `domains/campaign`; it may never import
> `domains/campaign/api/useCampaign`.

| Layer | May import | May **not** import |
|-------|-----------|-------------------|
| `app` | everything | — |
| `screens` | `domains/*` (public API), `ui`, `lib` | another screen |
| `domains/x` | `domains/y` (public API), `ui`, `lib` | `screens`, `app`, deep paths |
| `ui` | `lib`, `styles` | `domains`, `screens` |
| `lib` | third-party | `domains`, `screens`, `ui` |

**A new workspace page needs an address.** Add it to `navItems.ts` and to `VIEWS` in
`app/CampaignRoute.tsx` (ADR-0052 IMP-002). It takes the open record from its address as
`record`, and links with `PlaceLink`. A page whose store outlives it uses `useStorePlace`.

Deep imports are what turn a domain split into a ball of mud. With this many
cross-referencing entities it happens within a month unenforced, so the barrel file is not
bureaucracy — it is the thing that lets a domain's internals be refactored without grepping
the codebase.

`ui/` staying domain-ignorant is what makes Storybook worth having: a primitive that
imports a Character type cannot be rendered in isolation.

**A component is a folder.** `ComponentName/ComponentName.tsx`, its CSS module, and an
`index.ts` barrel. Siblings import the folder, never the file. Shared styles are not
parked on a neighbour — if two components need different rules, they have two modules.

### DTOs stop at `api/`

Wire types are generated from the backend's OpenAPI document into `lib/api/schema.d.ts`
([ADR-0015](adr/adr-0015-frontend-api-contract.md)). They may be imported only by
`lib/api/` and a domain's `api/` folder. `adapters.ts` turns a DTO into the domain's model
on the way in, and a model into a request body on the way out, so hooks and components
never see a wire shape. A backend rename then touches one adapter function.

Adapters are pure functions over plain, immutable data, never classes: React re-renders on
reference change, TanStack Query shares structure only for plain objects, and a cached
class instance loses its prototype. Classes are for infrastructure with a lifecycle, such
as the SSE reader.

### How much tactical DDD on the client

Bounded contexts and published interfaces: yes, throughout. Tactical patterns: only in
`model/`, and only where the client holds a rule the server does not decide for it.

Most domains have thin models — types and formatting. `adventure/model/` is the exception,
because authoring is genuinely client-side: what is Quillbert's idea and what the GM accepted
is a state the UI owns until Save, and changes from the chat are applied to an unsaved form.
Clue coverage, which must warn *as the GM types*, is planned. Those are pure functions over data
the server returned — not aggregates, and not a second copy of the server's validation.

The rule: if the server decides it, the client does not model it. If the client decides it
before a request is made, the client models it properly.

### State, by concern

- **Server state** — TanStack Query hooks in `domains/*/api/`. Keys namespaced by domain,
  always including `campaignId`, so switching campaigns invalidates cleanly.
- **UI state** — Zustand slices in `domains/*/store.ts`; shell state in `app/shell/`.
  Ephemeral, never persisted.
- **Streaming** — generic SSE reader in `lib/`, event semantics in `domains/assistant/`.

## Enforcement

Prose boundaries drift. A rule is enforced only when a tool fails the build on it; until
then it is a convention, and this table says which is which.

| Side | Tool | Enforces | State |
|------|------|----------|-------|
| Backend | `import-linter` contracts in `pyproject.toml` | the layer table | **Enforced** in CI |
| Frontend | `oxlint` `no-restricted-imports` | DTOs only in `api/` ([ADR-0015](adr/adr-0015-frontend-api-contract.md)) | Planned in [#27](https://github.com/PiotrMieszczak/Quillbert/issues/27) |
| Frontend | not chosen | the import table, deep-import ban | **Convention only** — no tool yet |

`tests/architecture/` additionally asserts what lint cannot: that no SDK is imported
outside its adapter, and that `application` is reachable without importing a single
adapter module.

## Trade-offs worth knowing

**This is more structure than a small app needs.** The mapper layer, the port definitions,
and the double repository implementation are real overhead — perhaps 15% more files for the
same behaviour. It pays off when the domain is the valuable part and the infrastructure is
replaceable, which is the bet being made here. If the domain turns out to be thin, this
will feel like ceremony, and collapsing `ports` into `application` is the cheapest retreat.

**The hexagon's weakest seam is the mapper.** Every schema change touches `tables.py`,
`mappers.py`, and the entity. Keeping the schema *close* to the domain shape — mapping,
not translating — keeps that cost low; letting them diverge for convenience is what makes
people abandon the pattern.

**Frontend domains will want to share types.** Resist a `shared/domain` grab-bag: put
genuinely cross-context types in `lib/`, and let one domain import another's public API for
the rest. A shared bucket becomes the place every rule goes to hide.

**Symmetry between the two apps is a goal, not a rule.** They point dependencies the same
way and name contexts the same way. They do not need the same layer count, and forcing the
backend's ports onto a client that protects no invariants would be pattern-matching rather
than design.
