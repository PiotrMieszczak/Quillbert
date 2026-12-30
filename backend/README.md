# Backend

FastAPI service for Quillbert. It owns conversations, retrieval, ingestion, and
every model call. The SPA in `frontend/` talks to it over HTTP; streaming uses
[AG-UI](https://docs.ag-ui.com/) over SSE ([ADR-0009](../docs/adr/adr-0009-ag-ui-protocol.md)).

## What runs today

A Research chat turn over the campaign's indexed documents, stored in PostgreSQL, and
document upload.

- `POST /api/v1/campaigns/{cid}/conversations` — start a conversation (`mode: research`)
- `GET /api/v1/campaigns/{cid}/conversations` — the campaign's conversations, newest first
- `GET /api/v1/campaigns/{cid}/conversations/{id}/messages` — history, with citations
- `POST /api/v1/campaigns/{cid}/conversations/{id}/messages` — body is AG-UI's
  `RunAgentInput` (only the last user message is read); response is spec AG-UI over
  `text/event-stream`: `RUN_STARTED`, the `search_documents` tool call, the text message,
  a `dm.citation` custom event per source, `RUN_FINISHED` (or `RUN_ERROR`)
- `POST /api/v1/campaigns/{cid}/documents` — upload a file (multipart field `file`): `202`
  and a `queued` document, or `200` and the existing one when the campaign already has
  those bytes. `GET .../documents` and `GET .../documents/{id}` list and poll. PDF,
  Markdown, text and DOCX only, checked by extension *and* content; the limit is
  `MAX_UPLOAD_MB` (200). Files go to the `FileStore` (`FILE_STORE_PATH`, a Docker volume in
  compose). A worker thread then takes each queued document through extraction
  (PyMuPDF; Tesseract for scanned pages), chunking, embedding (Gemini via OpenRouter) and
  indexing into `chunk`, ending `indexed`, `failed`, or `awaiting_ocr`. Without
  `OPEN_ROUTER_API_KEY`, in-memory storage gets a fake embedder (vectors labelled `fake`);
  with `DATABASE_URL` set, ingestion is off and uploads stay `queued`, so fake vectors never
  reach a real store. Local OCR needs `brew install tesseract tesseract-lang`;
  the Docker image ships it. `INGESTION_WORKER=false` turns the worker off.

Each question embeds the query, runs hybrid search over the campaign's indexed chunks, and
sends the top hits to the model as a Sources block (`adapters/llm/prompts/quillbert.py`,
ADR-0026). No hits still calls the model, with an empty Sources block: it says the
material does not cover the question, then may offer ideas, which the panel marks. With
`OPEN_ROUTER_API_KEY` the model is `CHAT_MODEL` on `CHAT_PROVIDER`, pinned zero-retention
(`adapters/llm/openrouter.py`); without it `adapters/llm/fake.py` replies. Conversations live in PostgreSQL when
`DATABASE_URL` is set, and in memory (with a warning in the log) when it is not. In
memory, the app ships copies of the hosted D&D 2024 and Traveller 2e character sheets
(`adapters/persistence/memory/fixtures/sheets/`, updated by hand), so stat blocks show
without an admin step. A
conversation must belong to a campaign the caller owns; create one in the campaign picker
or with `POST /api/v1/campaigns`.
The HTTP surface is specified in [docs/api-contract.md](../docs/api-contract.md).

## Architecture

Hexagonal, as in [docs/folder-structure.md](../docs/folder-structure.md). Dependencies
point inward. The conversation rules do not import FastAPI, a database, or a model SDK.

```
entrypoints  →  application  →  ports  ←  adapters
                     │            │
                     └──── domain ┘
composition.py is the only module that names both sides of a port
```

| Package | Role | Present now |
|---------|------|-------------|
| `app/domain/` | Entities and values. Stdlib only | `assistant/` — `Conversation`, `Message`, `Mode` |
| `app/ports/` | Protocols the use cases depend on | `ConversationRepo`, `LLMProvider`, `Clock` |
| `app/application/` | Use cases. Receives ports, never an adapter | `StartConversation`, `RunAssistantTurn`, `ListMessages` |
| `app/adapters/` | Implementations of ports | SQLAlchemy and in-memory repos, fake LLM, clocks |
| `app/entrypoints/http/` | Driving adapter. Routers, Pydantic schemas, SSE, error mapping | Assistant routes |
| `app/composition.py` | Wires ports to adapters and hangs use cases on `app.state` | `build_app()` |
| `app/config.py` | Runtime settings from the environment | `DATABASE_URL` |

`import-linter` (contracts in `pyproject.toml`) and `tests/architecture/` fail the build
if a layer imports inward the wrong way, if a provider SDK is imported outside
`app/adapters/llm/` (BND-002, [ADR-0006](../docs/adr/adr-0006-llm-gateway.md)), or if
SQLAlchemy, psycopg, or Alembic is imported outside `app/adapters/persistence/sqlalchemy/`.

## Develop

Python 3.11 or newer.

```bash
python3.11 -m venv .venv
source .venv/bin/activate
pip install -e ".[dev]"

ruff check app tests
lint-imports
pytest
```

Application tests use the in-memory repository and the fake LLM, so they need no
database. The repository contract tests in `tests/adapters/` run against both the
in-memory repo and PostgreSQL; the PostgreSQL half is skipped locally unless
`TEST_DATABASE_URL` is set (see [Run the Postgres tests](#run-the-postgres-tests)), and
fails rather than skips in CI.

## Run both apps

From the repository root, `docker compose up --build`. See the
[root README](../README.md#run-it-with-docker) for URLs and everyday commands. The
backend container serves uvicorn; apply migrations with `alembic upgrade head`.

## Database

PostgreSQL 16 with the `pgvector` extension, in the `db` service of `compose.yaml`
([ADR-0013](../docs/adr/adr-0013-postgres-for-local-and-hosted.md)). Its data lives in
the `pgdata` Docker volume, so it survives `docker compose down` and container restarts.

### What to install

| Need | Install | Notes |
|------|---------|-------|
| Docker runtime (required) | [OrbStack](https://orbstack.dev/) or [Docker Desktop](https://www.docker.com/products/docker-desktop/) | Runs Postgres. Check with `docker compose version` |
| A GUI to browse tables (pick one) | [TablePlus](https://tableplus.com/), [DBeaver](https://dbeaver.io/) (free), [Postico](https://eggerapps.at/postico2/) (macOS) | All connect with the details below |
| `psql` on your machine (optional) | `brew install libpq`, then `brew link --force libpq` | Or skip it and use `psql` inside the container |

### Connect

Start only the database if that is all you need:

```bash
docker compose up -d db
```

| Field | Value |
|-------|-------|
| Host | `localhost` |
| Port | `5432` |
| User | `dm` |
| Password | `dm` |
| Database | `dm_assistant` |
| URL | `postgresql://dm:dm@localhost:5432/dm_assistant` |

These credentials are for local development only. Inside compose, the backend reaches
the database as `db:5432`, not `localhost` — inside a container, `localhost` is the
container itself.

A shell on the database, without installing anything:

```bash
docker compose exec db psql -U dm -d dm_assistant
```

Things worth typing there:

```sql
\dt                                   -- list tables
\d message                            -- one table's columns, indexes, foreign keys
SELECT * FROM alembic_version;        -- which migration the schema is at
SELECT id, campaign_id, mode, started_at FROM conversation ORDER BY id DESC LIMIT 10;
SELECT role, mode, left(content, 60) FROM message WHERE conversation_id = 1 ORDER BY id;
\q                                    -- quit
```

### Run the backend outside Docker against it

```bash
docker compose up -d db
cd backend && source .venv/bin/activate
export DATABASE_URL=postgresql+psycopg://dm:dm@localhost:5432/dm_assistant
alembic upgrade head
uvicorn app.composition:build_app --factory --reload
```

`postgresql+psycopg://` tells SQLAlchemy which driver to use; GUI clients take the plain
`postgresql://` form.

### Change the schema

The tables are defined in `app/adapters/persistence/sqlalchemy/tables.py`. Every change
to them needs a migration in `.../migrations/versions/` — a schema change must never
require deleting a campaign (ADR-0013 IMP-002).

```bash
alembic revision --autogenerate -m "add document table"   # drafts a migration; read it
alembic upgrade head                                      # apply
alembic downgrade -1                                      # undo the last one
```

Autogenerate compares `tables.py` with the live database. Review what it writes:
it cannot detect renames, and data changes are yours to add. `tests/adapters/test_migrations.py`
fails if `tables.py` and the migrations disagree, and every migration is run down and up
again in the test suite.

### Run the Postgres tests

The tests empty the tables they use, so never point them at a shared Supabase project. Use a
throwaway pgvector container (the one CI uses):

```bash
docker run -d --rm --name test-pg -e POSTGRES_USER=dm -e POSTGRES_PASSWORD=dm \
  -e POSTGRES_DB=dm_test -p 127.0.0.1:54329:5432 pgvector/pgvector:pg16
export TEST_DATABASE_URL=postgresql+psycopg://dm:dm@127.0.0.1:54329/dm_test
pytest -rs
docker stop test-pg
```

### Run the end-to-end tests

Playwright drives the built frontend against this backend, on the same throwaway Postgres in a
database of its own ([ADR-0059](../docs/adr/adr-0059-end-to-end-tests.md)). It starts and stops
both apps itself, and needs no key. With `test-pg` from above running:

```bash
docker exec test-pg createdb -U dm dm_e2e   # once per container
cd ../frontend
npx playwright install chromium   # once
npm run test:e2e                  # add -- --ui to watch and step through
```

`E2E_DATABASE_URL` points it at another local database, `E2E_PYTHON` at another Python than
`backend/.venv`. A test asks Quillbert something with `gm.ask(question, { reply, calls })`: the
scripted model gives that reply and calls those tools. Two tests cannot script the same question
differently.

### Start over

```bash
docker compose down -v      # -v also deletes the pgdata volume: every row is gone
```

## Deployment (later)

Two modes, same code and the same database engine
([ADR-0013](../docs/adr/adr-0013-postgres-for-local-and-hosted.md), PRIN-004). Neither is
a migration of the other.

**Local.** PostgreSQL runs beside the API — a container or an installed service
(ADR-0013 IMP-001). There is no SQLite fallback. Uploaded files go to local disk through
the `FileStore` port. Ollama can serve the chat model with no outbound API; embeddings still call Voyage, so uploading needs the network and search without it is keyword-only ([ADR-0016](../docs/adr/adr-0016-voyage-embeddings.md)).

**Hosted.** The same PostgreSQL, as a managed service or self-hosted on the operator's
hardware. The backend image runs `alembic upgrade head` before it serves and needs
`DATABASE_URL`. Uploaded files stay behind `FileStore`: disk or an object store. Which
object store is a deployment note, not an ADR (ADR-0013 IMP-005). Claude is reached
through the LLM Gateway; switching providers is settings, not a redeploy
([ADR-0006](../docs/adr/adr-0006-llm-gateway.md)).

In both modes, schema changes go through versioned migrations. Ingestion runs as a
worker (`entrypoints/worker/`), separate from the request process, so document processing
does not block a session (PRIN-003).
