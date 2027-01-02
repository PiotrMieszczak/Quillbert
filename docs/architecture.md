# Architecture

The same diagrams are on a Miro board — **[open the architecture board](https://miro.com/app/board/uXjVHrcVIJQ=/)** — which is
easier to walk someone through than a page of Mermaid. This file stays the source of
truth; the board mirrors it.

## Shape

```mermaid
flowchart TB
    subgraph FE["Frontend — React 19 + Vite + TypeScript"]
        UI["Screens (CSS Modules + design tokens)"]
        RQ["TanStack Query — server state"]
        ZS["Zustand — UI state"]
        SSE["@ag-ui/client HttpAgent — streaming"]
    end

    subgraph BE["Backend — FastAPI"]
        API["REST endpoints"]
        ING["Ingestion worker"]
        RET["Retrieval"]
        GW["LLM Gateway"]
    end

    subgraph EXT["Provider"]
        OR["OpenRouter<br/>zero-retention allowlist"]
    end

    subgraph DATA["Storage"]
        DB[("PostgreSQL<br/>tsvector + pgvector")]
        FS[("FileStore<br/>disk or object store")]
    end

    UI --> RQ --> API
    UI --> ZS
    SSE -.->|"token stream"| API

    API --> DB
    API --> ING
    ING -->|"extract → chunk → embed → index"| DB
    ING --> FS

    API --> RET --> DB
    RET -->|"grounding context"| GW
    GW --> OR

    style ING fill:#7FD4A0,color:#0A0C0F
    style GW fill:#E8B87A,color:#0A0C0F
```

The green path is deterministic and never calls a model. The amber path is the only
place a model is invoked.

## Stack

| Layer | Choice | Rationale |
|-------|--------|-----------|
| Frontend framework | React 19 + TypeScript (strict) | [ADR-0001](adr/adr-0001-react-vite-spa.md) |
| Build / dev server | Vite | Same ADR — SPA with no SSR need |
| Routing | React Router 8 | One route table; an address gives no access ([ADR-0052](adr/adr-0052-page-addresses.md)) |
| Server state | TanStack Query | Caching, polling for document status, invalidation |
| UI state | Zustand | Rail expansion, panel open, sheets, filters |
| Component primitives | Radix UI | Unstyled and accessible; the design is fully custom |
| Styling | CSS Modules + CSS custom properties | [ADR-0004](adr/adr-0004-css-modules-over-tailwind.md) |
| Component docs | Storybook | Primitives are documented as they are built |
| Backend | Python 3.11+ / FastAPI | [ADR-0001](adr/adr-0001-react-vite-spa.md) |
| Storage | PostgreSQL (`tsvector` + `pgvector`); hosted in v1, local in v2 | [ADR-0018](adr/adr-0018-hosted-first-local-v2.md) |
| Retrieval | Hybrid keyword + vector, RRF-fused | [ADR-0021](adr/adr-0021-gemini-embeddings-via-openrouter.md) |
| Embeddings | Gemini Embedding 2 via OpenRouter (zero-retention Vertex EU), 1024 dims — one fixed model, not switchable | [ADR-0021](adr/adr-0021-gemini-embeddings-via-openrouter.md) |
| Import sources | Upload; Google Drive via Picker (`drive.file`) | [ADR-0017](adr/adr-0017-import-sources.md) |
| Extraction | PyMuPDF for PDFs; Tesseract (`eng+pol`) for scanned pages; stdlib for Markdown, text, DOCX | Deterministic; [ADR-0002](adr/adr-0002-deterministic-extraction.md) IMP-005 |
| LLM access | Gateway over OpenRouter (zero-retention allowlist) | [ADR-0019](adr/adr-0019-openrouter-privacy-routing.md) |
| Assistant streaming | AG-UI protocol over SSE | [ADR-0009](adr/adr-0009-ag-ui-protocol.md) |
| Agent loop | Plain FastAPI — no framework, bounded tool loop | [ADR-0011](adr/adr-0011-assistant-tools.md) |
| Assistant | One profile: cited facts, marked ideas · In character | [ADR-0026](adr/adr-0026-one-assistant-claim-provenance.md), [ADR-0012](adr/adr-0012-two-ai-modes.md) |
| Testing | Vitest + Testing Library, Playwright, pytest | |

## Repository layout

A plain workspace, not an Nx monorepo — two apps and a small shared library do not need
a build orchestrator. [folder-structure.md](folder-structure.md) is authoritative for
both trees; this is the outline.

```
Quillbert/
├── docs/                     # this documentation
├── frontend/
│   ├── src/
│   │   ├── app/              # router, providers, shell
│   │   ├── screens/          # login, campaigns, workspace views
│   │   ├── domains/          # auth, campaign, cast, maps, quests, relationships, sessions, library, assistant
│   │   ├── ui/               # Radix wrappers + design-token primitives
│   │   ├── styles/           # tokens.css, reset, global
│   │   └── lib/              # api client, hooks, utils
│   └── vite.config.ts
├── backend/                  # hexagonal: ports and adapters
│   ├── app/
│   │   ├── domain/           # entities and values, stdlib only
│   │   ├── ports/            # protocols: repositories, llm, embeddings, search, mcp, files, clock
│   │   ├── application/      # use cases: assistant turn, upload, ingest, retrieval
│   │   ├── adapters/
│   │   │   ├── persistence/  # sqlalchemy (PostgreSQL, migrations, hybrid chunk search) + memory
│   │   │   ├── llm/          # the Gateway: openrouter, fake, prompts
│   │   │   ├── extraction/   # PyMuPDF, text, OCR (no LLM)
│   │   │   ├── mcp/          # client + address guard (ADR-0031)
│   │   │   └── files/        # FileStore: local disk (object store planned)
│   │   ├── entrypoints/      # http routers, worker
│   │   └── composition.py    # the only module wiring ports to adapters
│   └── pyproject.toml
├── compose.yaml              # backend, frontend (the database is Supabase Cloud)
└── README.md
```

## Ingestion pipeline

Deterministic end to end. No model is called at any step.

```mermaid
sequenceDiagram
    participant U as GM
    participant API as FastAPI
    participant W as Worker
    participant DB as PostgreSQL

    U->>API: POST /documents (file)
    API->>API: sha256 — already indexed? return existing
    API->>DB: insert document (status=queued, progress=0)
    API-->>U: 202 + document id
    Note over U,API: UI polls status — upload never blocks

    W->>DB: claim queued document
    W->>DB: status=processing
    W->>W: extract text per page (PyMuPDF; headings by font size)
    W->>W: near-zero characters? → OCR the page (Tesseract)
    W->>W: OCR confidence below the floor? → page left out, counted as unreadable
    W->>W: drop repeated headers, footers, watermarks
    W->>W: split on paragraph + heading boundaries, ~1,800 chars, ~200 overlap
    W->>W: embed each chunk (Gemini via OpenRouter, one text per request)
    W->>DB: insert chunks + tsvector + embedding
    W->>DB: status=indexed, progress=100
```

Failure sets `status=failed` and records `error`. Progress is written per processed page
so the design's percentage bar reflects real work: reading pages fills 0–50%, embedding
50–99%. If the embedder is down the document goes back to `queued` and the worker backs
off (30 s doubling to 15 min); a provider outage never marks a document `failed`. If
Tesseract is not installed, a scanned PDF waits in `awaiting_ocr`.

The worker is a thread inside the API process (`entrypoints/worker/`), started by the
app's lifespan. Claims use `FOR UPDATE SKIP LOCKED`, so two workers never take the same
document, but start-up requeues every `processing` document, which is only safe with one
process. Before running more than one replica, move the worker to its own process with a
claim lease.

Embedding is part of this deterministic path: it derives a vector from the document's own
text and invents nothing. BND-001 bars a **generative** model from ingestion, not every
model ([ADR-0021](adr/adr-0021-gemini-embeddings-via-openrouter.md) IMP-008).

## Retrieval and grounding

```mermaid
sequenceDiagram
    participant U as GM
    participant API as FastAPI
    participant R as Retrieval
    participant DB as PostgreSQL
    participant GW as Gateway

    U->>API: POST /assistant/messages
    API-->>U: AG-UI: RUN_STARTED
    API->>R: search(campaign, system, query)
    API-->>U: AG-UI: TOOL_CALL_START
    R->>R: embed the query (Gemini, keyword-only if unavailable)
    R->>DB: tsvector match + pgvector ANN, one query
    DB-->>R: two ranked lists
    R->>R: fuse (RRF), apply relevance floor
    R-->>API: context + citations, or nothing above the floor
    API-->>U: AG-UI: TOOL_CALL_RESULT
    API->>GW: prompt(style guide, context, question)
    GW-->>API: token stream, or an open_note_draft call
    API-->>U: AG-UI: TEXT_MESSAGE_CONTENT (delta, repeated)
    API-->>U: AG-UI: TOOL_CALL_START/ARGS/END open_note_draft (a draft; nothing written)
    API-->>U: AG-UI: CUSTOM dm.citation
    API-->>U: AG-UI: RUN_FINISHED
```

Every arrow back to the GM is an **AG-UI event**; everything between API, Retrieval, and
Gateway is our own code. The protocol governs the wire, not the logic
([ADR-0009](adr/adr-0009-ag-ui-protocol.md), [ADR-0011](adr/adr-0011-assistant-tools.md)).

**The grounding rule.** The prompt instructs the model to cite every factual statement
from the supplied context, to state plainly when the context does not answer a factual
question, and to leave its own ideas uncited (PRIN-001, AC-003). Retrieved chunk ids are
returned with the response and stored as citations, so every factual claim is traceable
to a source; the panel marks each paragraph without a valid citation as an idea
([ADR-0026](adr/adr-0026-one-assistant-claim-provenance.md)).

GM-private `notes` are excluded from retrieval context by default (DEC-004).

## One request, end to end

What actually happens when a GM types a question. **Only the middle band is AG-UI** — the
protocol owns the events on the wire and nothing else. Retrieval, the prompt, the provider
call, and the loop are all our own code ([ADR-0011](adr/adr-0011-assistant-tools.md)).

```mermaid
flowchart TB
    subgraph OURS_FE["Our code — frontend"]
        UI["AI panel<br/>bubbles, tool chips, cursor"]
        HOOK["@ag-ui/client HttpAgent<br/>RunAgentInput + event subscriber"]
    end

    subgraph PROTO["AG-UI — the wire, and only the wire"]
        EV["RUN_STARTED · TOOL_CALL_START/ARGS/END · TOOL_CALL_RESULT<br/>TEXT_MESSAGE_START/CONTENT/END<br/>CUSTOM: dm.citation · RUN_FINISHED · RUN_ERROR"]
    end

    subgraph OURS_BE["Our code — backend (no agent framework)"]
        EP["POST /assistant/messages<br/>the loop, ~40 lines"]
        RET["Retrieval<br/>hybrid: tsvector + pgvector, RRF"]
        GW["LLM Gateway<br/>owns the grounding prompt"]
    end

    subgraph EXT["Provider — swappable"]
        PROV["OpenRouter<br/>allowlisted models"]
    end

    DB[("PostgreSQL<br/>tsvector + pgvector")]

    UI -->|"question"| HOOK
    HOOK -->|"POST, SSE open"| EP
    EP -->|"1 · search(campaign, query)"| RET
    RET -->|"2 · keyword + vector"| DB
    DB -->|"3 · chunks + page spans"| RET
    RET -->|"4 · context + citations"| EP
    EP -->|"5 · prompt(context, question)"| GW
    GW -->|"6 · provider call"| PROV
    PROV -->|"7 · token stream"| GW
    GW -->|"8 · normalised tokens"| EP
    EP -->|"9 · emit events"| EV
    EV -->|"10 · typed events"| HOOK
    HOOK -->|"11 · render"| UI

    style PROTO fill:#c6dcff,stroke:#305bab
    style OURS_BE fill:#fff6b6,stroke:#af7e02
    style OURS_FE fill:#e7e7e7,stroke:#595959
    style EXT fill:#dedaff,stroke:#6631d7
    style GW fill:#f8d3af,stroke:#9b4a07
    style RET fill:#adf0c7,stroke:#087429
```

### The tools

The loop is bounded and the tool set is small ([ADR-0011](adr/adr-0011-assistant-tools.md)).
Today a turn runs retrieval (campaign documents, the GM's library, and the GM's connected
MCP sources) before one model call, and streams it as a tool chip; the model calls no
server tools yet. Only a drafted fight over its budget is sent back, once
([ADR-0049](adr/adr-0049-encounter-difficulty.md)).

| Tool | Purpose | Writes | Status |
|------|---------|--------|--------|
| `search_documents` | Hybrid search over indexed chunks | — | Built, run by the turn, not by the model |
| `summarise_session` | Starts a summary draft from one session's whole log, on the Sessions page ([ADR-0042](adr/adr-0042-session-summary-from-whole-log.md)) | **Draft only** | Built, run by the browser |
| `review_document` | Checks one adventure, uploaded or written here, read whole, for plot hooks and plot holes, on the Adventures page ([ADR-0053](adr/adr-0053-adventure-review.md)) | — | Built, run by the browser |
| `pick_fixes` | Ticks fixes and new hooks of the check on screen, and makes the file an adventure or works the fixes in, unsaved ([ADR-0057](adr/adr-0057-upgrading-a-checked-adventure.md)) | **Draft only** | Built, run by the browser |
| `open_adventure_draft` | Shows the outline of a whole new adventure as a card ([ADR-0055](adr/adr-0055-adventure-draft-in-one-call.md)) | **Draft only** | Built, run by the browser |
| `edit_adventure_draft` | Fills changes into the form of a written adventure, on the Adventures page ([ADR-0054](adr/adr-0054-written-adventures.md)) | **Draft only** | Built, run by the browser |
| `get_character`, `get_faction` | Campaign entities | — | Planned (#167) |
| `propose_character`, `propose_faction` | A draft plus per-field sources | **Draft only** | Planned (#166, #168) |
| `open_note_draft` | Shows a campaign note as a card under the reply ([ADR-0060](adr/adr-0060-saving-a-note-from-the-chat.md)) | **Draft only** | Built, run by the browser |
| `edit_note` | Fills changes into a saved note on its page ([ADR-0061](adr/adr-0061-notes-are-read-and-edited.md)) | **Draft only** | Built, run by the browser |

**No tool writes.** A proposal returns a populated form with the chunk ids each field came
from; the GM edits and submits through the normal `POST /characters`. The model suggests,
the GM commits — which is what keeps this downstream of
[ADR-0002](adr/adr-0002-deterministic-extraction.md) rather than in violation of it. A
saved campaign note goes through `/notes`, which stores it as an ordinary document.

### What owns what

| Layer | Owns | Does **not** own |
|-------|------|------------------|
| **AG-UI** | The event names and shapes crossing the wire | Retrieval, prompting, the loop, provider access |
| **Our endpoint** | The loop: retrieve → prompt → stream → emit | How search works; how providers differ |
| **Gateway** | Provider access **and the grounding prompt** | What gets retrieved |
| **Retrieval** | Chunk selection and ranking | Anything a model touches |

**There is no agent framework in this picture, deliberately.** LangChain, LangGraph, and
Pydantic AI would each take over the loop in step 5 — and with it the prompt assembly,
which is the one place PRIN-001's grounding rule is enforced. With one assistant and one
tool, that loop is a few dozen readable lines. See
[ADR-0011](adr/adr-0011-assistant-tools.md), which re-made the case of the superseded
ADR-0010.

**Where a framework would slot in**, if it ever earns its place: between the endpoint and
the Gateway, owning steps 5 through 8. The Gateway boundary is what keeps that swap
possible without touching the frontend, since AG-UI events would still be what reaches the
wire.

**There is no router.** Every message goes through one profile; there is no classifier
hop before the model ([ADR-0026](adr/adr-0026-one-assistant-claim-provenance.md)).

## Frontend state

Three distinct concerns, deliberately not merged:

- **Server state** — TanStack Query. Campaigns, entities, documents, messages. Document
  status polls while any document is `queued` or `processing`, then stops.
- **UI state** — Zustand. `navHover`, `navPinned`, `panelOpen`, `moreOpen`, `mob`,
  filters, composer visibility. Ephemeral, never persisted.
- **Streaming** — one `@ag-ui/client` `HttpAgent` per send (not `EventSource`: the send is
  a POST with a bearer token). Its subscriber appends text deltas to the reply being
  rendered, and the panel aborts the run on close and on "New conversation". When the run
  ends, the stored history is refetched and replaces the live reply.

The prototype holds all of this in one class component. That is correct for a prototype
and wrong for the app: server data and UI chrome have different lifetimes.

## Boundaries that matter

Each boundary says how it is enforced today; only the ones marked *Test* are
test-enforced.

**BND-001 — No generative model in the ingestion path.** Enforced structurally:
the ingestion use cases and `adapters/extraction/` have no import path to `adapters/llm/`
(the Gateway). A test asserts this. The embedding model is
not in scope: it derives vectors from the document's own text and writes no content
([ADR-0021](adr/adr-0021-gemini-embeddings-via-openrouter.md) IMP-008). Neither is
flag-only content screening: it runs after extraction, through the Gateway, and writes a
flag, never text ([ADR-0028](adr/adr-0028-safety-without-surveillance.md) NEG-001).
*Test:* `test_ingestion_cannot_reach_a_generative_model` in `backend/tests/architecture/`.

**BND-002 — All model calls go through the Gateway.** No provider SDK is imported outside
`adapters/llm/`. Provider switching is configuration, not code.
*Test:* `test_openrouter_is_only_named_under_llm_gateway` and `test_provider_sdks_only_under_llm_gateway`.

**BND-003 — Campaign scoping is enforced server-side.** Every query filters by
`campaign_id`. The frontend never sees another campaign's data. One shared read scope
exists, reached only through retrieval: the campaign owner's GM library, filtered to the
campaign's system ([ADR-0027](adr/adr-0027-layered-knowledge-admin-vault.md)). One GM's
library never reaches another GM's campaign. The shared vault is wizard-vault, a separate
read-only service to be queried during retrieval ([ADR-0029](adr/adr-0029-wizard-vault-service.md); not wired yet). The admin sees GMs' content only through a flagged item
([ADR-0028](adr/adr-0028-safety-without-surveillance.md)).
*Test:* per repository and router (the repo contract tests and `tests/entrypoints/*_http.py` check another campaign or owner gets nothing). No single test covers every route.

**BND-004 — The design prototype is never imported.** `Referee Workspace.dc.html` and
`support.js` are references. Values are transcribed into tokens; markup is rebuilt.
*Not tested:* enforced in review. The prototype files are not in the repository.

**BND-005 — Provider streams are normalised inside the Gateway.** Model-provider event
shapes never reach the wire; the Gateway converts them to AG-UI events, so switching
providers cannot change what the frontend sees
([ADR-0009](adr/adr-0009-ag-ui-protocol.md)).
*Not tested on its own:* the assistant HTTP tests read the AG-UI events the Gateway emits.

**BND-006 — No agent framework owns the loop.** The turn is plain code in
`application/assistant/run_turn.py`; when tools arrive, the loop stays there, bounded to a
fixed number of iterations. A framework there would also
own prompt assembly, moving the grounding rule out of the single place that enforces it
([ADR-0011](adr/adr-0011-assistant-tools.md)).
*Not yet applicable:* there is no tool loop yet; a turn retrieves, then makes one model call, or two
when a drafted fight is over its budget ([ADR-0049](adr/adr-0049-encounter-difficulty.md)).

**BND-007 — No tool writes to the campaign.** `propose_*` tools return drafts; the GM
confirms through the ordinary create endpoints. A test is to assert no proposal tool is
reachable from the ingestion path, keeping [ADR-0002](adr/adr-0002-deterministic-extraction.md)
structural rather than conventional.
*Not yet applicable:* no `propose_*` tool exists yet, so there is no test. Add one with the first proposal tool (#166).

**BND-008 — One profile per surface, uncited text shown as an idea, unsaved output never
indexed.** Quillbert and in-character each have one prompt strategy, built in exactly one
place. Every paragraph without a valid citation is marked as an idea
([ADR-0026](adr/adr-0026-one-assistant-claim-provenance.md)). Assistant and in-character
output is **never indexed** unless the GM saves it as a note — otherwise invention
becomes retrievable as fact, defeating
[ADR-0002](adr/adr-0002-deterministic-extraction.md) from the other direction.
*Partly built:* the panel marks uncited paragraphs as ideas (`paragraphs.ts`); nothing is indexed from a conversation until the GM saves a note, which is then an ordinary document (ADR-0060). In-character is built ([ADR-0051](adr/adr-0051-npc-talks.md)): its own profile in `prompts/in_character.py`, no paragraph marks since the whole talk is shown as not canon, and talks are never indexed.
