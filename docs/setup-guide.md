# Setup guide (finishing the stack)

A runbook for wiring the deployment the first time. The *architecture* (what runs where)
lives in [deployment.md](deployment.md); this is the step-by-step and, most importantly,
**where each variable goes**.

The stack: **Supabase Cloud** (Postgres + pgvector + Auth + Storage), **`ted106`** (the app
host, via the self-hosted Openship control plane on the maintainer's Mac), **Cloudflare R2**
(files), **OpenRouter** (LLM).

## Variable placement — the one table to get right

The rule: **public** values (safe in the browser bundle) go in **GitHub *variables*** and the
frontend build; **secrets** go in **GitHub *secrets*** and the backend's runtime env, never
in the frontend and never committed. Supabase data is protected by Row-Level Security, not by
hiding the publishable key — that's why it's public.

| Variable | Sensitivity | GitHub | Openship env | Frontend build | Where to get it |
|----------|-------------|--------|--------------|----------------|-----------------|
| `SUPABASE_URL` | **public** | **Variable** | ✓ | ✓ as `VITE_SUPABASE_URL` | Supabase → Settings → API (Project URL) |
| `SUPABASE_PUBLISHABLE_KEY` | **public** | **Variable** | ✓ | ✓ as `VITE_SUPABASE_PUBLISHABLE_KEY` | Supabase → Settings → API (publishable / anon) |
| `OPEN_ROUTER_API_KEY` | **secret** | **Secret** | ✓ (backend) | ✗ | openrouter.ai → Keys |
| `DATABASE_URL` | **secret** | **Secret** (for the migrate Action) | ✓ (backend) | ✗ | Supabase → Settings → Database (see note) |
| `CONNECTION_TOKEN_KEY` | **secret** | — | ✓ (backend) | ✗ | Generate once: `python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"`. Seals GMs' MCP tokens at rest (ADR-0031). Unset: connections save without tokens. Changing it makes saved tokens unreadable |
| `SUPABASE_SERVICE_ROLE_KEY` | **secret** | — | ✓ backend *(optional)* | ✗ | Supabase → Settings → API — only if the backend calls Supabase's Auth-admin or Storage APIs; **not needed** with direct Postgres + JWKS + R2 |
| `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`, `R2_ENDPOINT` | **secret** | — | ✓ (backend) | ✗ | Cloudflare → R2 → API tokens. **Unused until the R2 adapter ships**; no code reads them at v1.7.0 |
| `CHAT_MODEL`, `CHAT_PROVIDER` | config | — | optional | ✗ | Default `openai/gpt-6-luna` @ `azure` in `config.py`. Leave unset in Openship to take the default; a value set there overrides it. The provider must be in `ZDR_PROVIDERS` ([assistant-prompts.md](assistant-prompts.md#model-choice)) |
| `CHAT_REASONING_EFFORT`, `CHAT_MAX_TOKENS`, `CHAT_TEMPERATURE`, `HISTORY_MESSAGES` | config | — | optional | ✗ | Defaults `low`, `8000`, unset, `6` |
| `REVIEW_MAX_TOKENS`, `REVIEW_REASONING_EFFORT` | config | — | optional | ✗ | The check of an adventure (ADR-0053). Defaults `24000`, `medium` |
| `IMAGE_MODEL`, `IMAGE_PROVIDER` | config | — | optional | ✗ | Defaults `google/gemini-3.1-flash-lite-image` @ `google-vertex/global` (ADR-0036). The provider must be in `ZDR_PROVIDERS`. Unset `OPEN_ROUTER_API_KEY` gives a fake image |
| `IMAGE_DAILY_PER_USER`, `IMAGE_DAILY_USD` | config | — | optional | ✗ | Defaults `20` images per user and `$5` for everyone per UTC day. Counted in the API process, so a restart resets them: also set a spending limit on the OpenRouter key |
| `EMBEDDING_MODEL`, `EMBEDDING_PROVIDER` | config | — | optional | ✗ | Defaults `google/gemini-embedding-2` @ `google-vertex/eu` (ADR-0021). Changing the model is a re-embed migration, not a setting: startup refuses a mismatch |
| `FILE_STORE_PATH` | config | — | set by compose (`/data/files`) | ✗ | Where uploads live until the R2 adapter ships; a named volume (`files`) |
| `MAX_UPLOAD_MB` | config | — | optional (default 200) | ✗ | Upload size limit. Behind Cloudflare Free the real cap is 100 MB |

**No JWT secret.** This project uses asymmetric signing keys, so there's no shared secret to
store — see [Auth tokens](#auth-tokens-verified-via-jwks-no-secret) below.

**So, directly:** `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` are GitHub **variables**
(public); `OPEN_ROUTER_API_KEY` is a GitHub **secret**.

> **`DATABASE_URL` gotcha (two of them).** Use the **Session pooler** connection string
> (port `5432`) — alembic runs DDL, which the transaction pooler (`6543`) does not support
> well. And change the scheme from `postgresql://…` to **`postgresql+psycopg://…`** — the
> backend uses the psycopg driver.

## Auth tokens: verified via JWKS, no secret

This project uses Supabase's **asymmetric JWT signing keys**, so there is **no shared JWT
secret to store or paste anywhere**. The backend verifies Supabase-issued tokens against the
public JWKS endpoint, derived from `SUPABASE_URL`:

```
<SUPABASE_URL>/auth/v1/.well-known/jwks.json
```

Those are verify-only public keys, so nothing secret is involved — consistent with
[ADR-0020](adr/adr-0020-supabase-auth.md) IMP-001 ("JWKS / shared secret"). The legacy shared
JWT secret (Settings → JWT Keys) is deprecated for new projects; don't use it.

## Database migrations run in CI, not on app boot

Migrations are applied by the **`Migrate database`** GitHub Action
([.github/workflows/migrate.yml](../.github/workflows/migrate.yml)) — a dedicated, gated
step. The backend container no longer runs `alembic upgrade head` on boot; it only serves.

- **Alembic in the repo is the single source of truth** for the schema
  ([ADR-0013](adr/adr-0013-postgres-for-local-and-hosted.md) IMP-002). Do **not** apply
  schema through the Supabase dashboard or MCP — that creates a parallel history that fights
  alembic.
- The Action runs as part of every **release** (see below), and on manual **Run workflow**
  (`workflow_dispatch`). It needs the `DATABASE_URL` secret of the `production` environment.
- **Ordering is automatic:** the release workflow migrates, then deploys. Gate it further by
  adding required reviewers to the `production` environment in repo settings.
- **Local development migrates the dev project, never prod:** run `alembic upgrade head`
  with `DATABASE_URL` pointing at the **Quillbert dev** project.

## Releases

Versions are semantic (`vX.Y.Z`) and produced by **release-please**
([.github/workflows/release-please.yml](../.github/workflows/release-please.yml)) from the
Conventional Commit messages on `main`.

1. Every push to `main` runs CI and updates one open **release PR**: the next version, plus
   `CHANGELOG.md` entries from the `feat`/`fix` commits since the last release.
2. Merging that PR tags the release, creates a GitHub release, runs **CI** on that commit,
   then **Migrate database** and **Deploy** against production, in that order. A red CI
   stops the release before it touches production.
3. Nothing reaches production between releases. `main` is tested, not deployed.

Version bumps: `fix` → patch, `feat` → minor, a breaking change → minor while below 1.0.
The version is kept in `version.txt`, `frontend/package.json` and `backend/pyproject.toml`.

## Rollback and deploying a version

GitHub cuts versions and starts the release deploy; Openship owns every deployment after
that. Rollback and redeploy are done by hand, in the Openship app (project → Deployments) or
the CLI. Each deployment is listed by commit, not by tag:

```bash
openship deployment list --project proj_cGL8BrBLA8VtUdF5
```

- **Roll back** to an earlier deployment: `openship deployment rollback <deployment-id>`.
  `openship deployment pin <deployment-id>` keeps a known-good one's artifact for rollback.
- **Deploy a specific version** not in the list: resolve the tag to its commit, then deploy
  it.

  ```bash
  openship deploy --project proj_cGL8BrBLA8VtUdF5 --branch main --commit "$(git rev-list -n1 v1.0.0)" --watch
  ```

- **The database does not roll back.** Migrations stay applied; Alembic only moves forward
  in CI. An older build is safe only if it runs against the newer schema — added tables and
  nullable columns are fine, renames and drops are not. When they are not, fix forward with
  a new release instead of rolling back.

## Runbook

**1. Supabase (dashboard)**
- Confirm `pgvector` is enabled (`create extension if not exists vector with schema extensions;`).
- Collect the values from the table above (Settings → API / Database).
- For login: Auth → Providers → enable **Google** (add the OAuth client ID/secret and the
  redirect URL Supabase shows); Auth → Emails for password reset. (Needed before auth works;
  can wait if you're only testing the API.)

**2. GitHub (repo → Settings)**
- **Secrets and variables → Actions → Variables:** add `SUPABASE_URL`,
  `SUPABASE_PUBLISHABLE_KEY`.
- **Secrets and variables → Actions → Secrets:** add `DATABASE_URL` (session-pooler,
  `postgresql+psycopg://…`), `OPEN_ROUTER_API_KEY`. (Add others only if a workflow needs
  them.)

**3. Run the first migration**
- Actions → **Migrate database** → **Run workflow** (on `main`). It applies the current
  schema to Supabase. Confirm it's green before deploying the app.

**4. Openship (deploy the app to `ted106`)**
- Create a project for the repo (two services: `backend` and `frontend`, each from its
  `Dockerfile`), targeting the `mikrus ted106` server.
- Set the project **env**:
  - backend: `DATABASE_URL`, `SUPABASE_URL` (verifies login tokens; without it every
    request is 401), `OPEN_ROUTER_API_KEY`, `CONNECTION_TOKEN_KEY`, the four `R2_*` (plus
    `SUPABASE_SERVICE_ROLE_KEY` only if you call Supabase's Auth-admin/Storage APIs) — set
    these as secrets in Openship (not committed). No JWT secret — tokens verify via JWKS.
  - frontend build: `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` (public; passed as
    Docker build args — the login screen throws at startup without them).
- Public endpoint: override the frontend's ports in Openship to bind IPv6 443 only
  (`openship service update frontend <file>` with `{"ports":[":::443:443"]}`; `[::]:…` is
  not parsed, use `:::`; one binding per container port). The backend publishes no port.
  TLS: make a key and CSR locally into the gitignored `.tls/`
  (`openssl req -new -newkey rsa:2048 -nodes -keyout .tls/key.pem -out .tls/quillbert.csr
  -subj /CN=quillbert.app -addext "subjectAltName=DNS:quillbert.app,DNS:*.quillbert.app"`),
  sign it in Cloudflare (SSL/TLS → Origin Server → Create Certificate → *Use my private key
  and CSR*), then set `TLS_CERT_B64` and `TLS_KEY_B64` (`base64 -i <pem>`) as secrets on the
  `frontend` service. In Cloudflare, add an `AAAA` record `@` → the server's IPv6
  (proxied) and set SSL/TLS to **Full (strict)** right after the deploy (443 has no listener
  before it, so Full gives a 521). Optional Mikrus subdomains via the `domains` tool:
  `quillbert` and `quillbertapi`, zone `mikrus.dev`, port `443`, `https: true`. Keep nothing
  else public; Supabase is reached as an external HTTPS service.
- Deploy and check health (see **Check it's live** below).
- **Deploy on release:** `.github/workflows/deploy.yml` runs `openship deploy` when a
  release is cut (see **Releases**). Openship lives on the Mac, so the job needs a **self-hosted runner on
  the Mac** labelled `openship` (repo Settings → Actions → Runners → New self-hosted
  runner, macOS; add the label `openship`; run it as a service). The runner user must be
  logged in to Openship. Never let it run PR code — the workflow triggers on `main` only.

**Supabase dashboard, once (Authentication)**
- URL Configuration → **Site URL** and **Redirect URLs**: `https://quillbert.app` (plus
  `https://quillbert.app/**`, and `http://localhost:8080` for local compose). Sign-in with Google and password-reset links
  return there; anything not listed is refused. They return to `/`, and the
  app then opens the page the GM asked for (ADR-0052).
- Providers → **Google**: enable it with a Google OAuth client whose redirect URI is
  `<SUPABASE_URL>/auth/v1/callback`.
- **Sign-in and security** (Settings tab, #191) relies on these. Providers → Email →
  **Secure email change** on (the default): a new address is confirmed from both inboxes.
  Authentication → Settings → **Manual linking** on: without it, Connect Google fails for
  accounts made with email and password. **Secure password change** can stay off: the tab
  checks the current password by signing in with it first.

**Check it's live**
- Frontend: `https://quillbert.app/` → 200 (the SPA).
- Backend: `https://quillbert.app/api/v1/campaigns` without a token → 401. Swagger UI and ReDoc are
  off in production (`/docs` and `/redoc` → 404 there): the `ENABLE_API_DOCS` variable is
  unset, and the frontend nginx does not proxy `/docs`, `/redoc` or `/openapi.json`.

**5. Local development**
- A gitignored `.env` with the **public** `VITE_*` values and a local/dev `DATABASE_URL`.
  Apply migrations locally with `alembic upgrade head` (from `backend/`) — the app no longer
  does it on start.

## Notes

- Supabase free tier: ~500 MB database, 1 GB storage, and it **pauses after ~7 days idle**
  (one click to resume) — expect that on a tool used only on session nights.
- Openship's control plane runs on the Mac; deploys/management need it on, the running app
  on `ted106` does not.
