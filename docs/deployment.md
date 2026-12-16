# Deployment

How v1 runs. v1 is **hosted-first** ([ADR-0018](adr/adr-0018-hosted-first-local-v2.md));
running the full stack on a game master's own machine is a v2 goal.

Which host, database, and file store sit behind the architecture is a **deployment choice,
not an ADR** — the decision records fix the *ports* (PostgreSQL per
[ADR-0013](adr/adr-0013-postgres-for-local-and-hosted.md); the `FileStore` object store per
[ADR-0013](adr/adr-0013-postgres-for-local-and-hosted.md) IMP-005,
[ADR-0017](adr/adr-0017-import-sources.md)), and this file records the concrete providers.
Swapping any is a change *here*, not to a decision record.

## Shape

The app runs on one small server the maintainer owns; the database and auth are a **managed
service**; files are object storage. Openship is the deploy manager, run **self-hosted**.

| Layer | Choice | Notes |
|-------|--------|-------|
| Deploy manager | **Openship, self-hosted** — the desktop app on the maintainer's Mac | Free, open-source control plane. It connects to `ted106` over SSH and deploys the app there; the `openship` CLI drives the same local control plane. **Openship Cloud is not used** — its free tier only rents managed servers and gates domain routing behind a paid plan, so the self-hosted control plane is the free path. |
| App host | **Mikrus `ted106`** (8 GB / 2 vCPU, Ubuntu 24.04, Docker) | Unprivileged LXC, connected to Openship over SSH (IPv4 `37.27.111.248:10106`, key auth). Runs **only the DM app** (FastAPI + ingestion worker + the built frontend). Public ingress is the server's IPv6 (any port, incl. 443) + two TCP ports `20106`/`30106` on the shared IPv4. Quillbert publishes only IPv6 `443`, serving TLS itself (see **Publishing**). |
| Data + Auth + Storage | **Supabase Cloud** (free tier) — project `DM Assistant` (`zfhluuonhmexjfhjjghf`), region `eu-west-3`; Postgres 17 + **pgvector** + Auth (GoTrue) + Storage | Managed, so **zero load on `ted106`**. pgvector enabled ([ADR-0021](adr/adr-0021-gemini-embeddings-via-openrouter.md)). The box now hosts only the app, which fits 2 vCPU / 8 GB comfortably. |
| Auth | **Supabase Auth** (GoTrue, hosted) | The backend validates Supabase-issued JWTs. Supersedes hand-built auth — [ADR-0020](adr/adr-0020-supabase-auth.md). |
| Files | **Local disk today; Cloudflare R2 planned** (S3-compatible, the `FileStore` object-store adapter, not built) | Off-box, zero egress, presigned URLs. Supabase Storage (free 1 GB) is an alternative; R2 keeps files independent. **Today** uploads go through the local-disk `FileStore` onto the `files` Docker volume on `ted106` (`FILE_STORE_PATH`); the R2 adapter replaces it, and until then those files live only on the box. Cloudflare Free caps a proxied upload at 100 MB. |
| LLM | **OpenRouter**, zero-retention allowlist ([ADR-0019](adr/adr-0019-openrouter-privacy-routing.md)) | Reached with `OPEN_ROUTER_API_KEY`. |

## How it's wired

- **Openship (on the Mac) manages, `ted106` is the compute.** The self-hosted Openship
  control plane runs on the maintainer's Mac and deploys the DM app onto `ted106` over SSH
  (in Docker). The Mac must be on to deploy or manage; the deployed app keeps running on
  `ted106` independently.
- **The app talks to Supabase Cloud over the network** — Postgres (connection string /
  pooler) for data, and the Supabase API (Auth, Storage) over HTTPS. Nothing
  database-related runs on `ted106`.
- **Publishing (Mikrus model).** Only Quillbert needs a public endpoint, and it is reached
  over the server's **IPv6**. The frontend publishes one port, IPv6 `443` (`:::443:443`, an
  Openship service port override), and serves TLS there; the backend publishes nothing and
  is reached only through the frontend's `/api/` proxy. No plain-HTTP port is public.
  - `quillbert.app`: Cloudflare `AAAA` → the server's IPv6, proxied, SSL mode **Full
    (strict)**. Cloudflare connects on 443 and checks the origin's **Cloudflare Origin CA**
    certificate (`quillbert.app`, `*.quillbert.app`). Openship holds it on the
    `frontend` service as secrets `TLS_CERT_B64` and `TLS_KEY_B64` (base64 PEM);
    `frontend/tls.sh` writes them out and adds `listen 443 ssl` when nginx starts. Without
    them, as in local compose, nginx serves plain HTTP on 80 only. The private key was made
    locally; it lives in Openship and the gitignored `.tls/` on the Mac, never in the repo; renewing means a new key + CSR and the dashboard's
    *Origin Server → Create Certificate → Use my private key and CSR*.
  - `quillbert.mikrus.dev` and `quillbertapi.mikrus.dev`: Mikrus free subdomains. They sit
    behind Mikrus's own Cloudflare, which dials the origin over plain HTTP unless the
    subdomain is set to `https: true`. Both point at IPv6 `443` with `https: true`, so that
    leg is encrypted too; `quillbertapi` is now just another name for the frontend. Our
    certificate does not name them, so they work only while Mikrus's proxy skips that check;
    if it stops, retire them. `quillbert.app` is the canonical URL.
  Supabase is reached as an external HTTPS service, not published from the box.

## Environments

Two Supabase projects keep development away from production data. There is no deployed dev
site yet: dev is the maintainer's machine.

| | Dev | Production |
|---|---|---|
| App runs on | Local machine (Docker Compose or `uvicorn` + `vite`) | `ted106` through Openship |
| Supabase project | **Quillbert dev** (free tier) | `DM Assistant` (`zfhluuonhmexjfhjjghf`) |
| Credentials live in | Root `.env`, `frontend/.env.local` | Openship project env; GitHub `production` environment |
| Schema changes | `alembic upgrade head` by hand | **Migrate database**, run by each release |
| Deploys | — | Merging the release PR ([setup guide → Releases](setup-guide.md#releases)) |

Never put production credentials in a local `.env`.

## Environment & secrets

Frontend variables are **public** (they ship in the browser bundle); backend values are
**secret**. Never commit secrets.

**Public — frontend build (`VITE_` prefix, our Vite stack), fine as plain CI variables:**

| Variable | Value / source |
|----------|----------------|
| `VITE_SUPABASE_URL` | `https://zfhluuonhmexjfhjjghf.supabase.co` |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | `sb_publishable_…` (Supabase → Settings → API) |

Data is protected by Supabase **Row-Level Security**, not by hiding these — that's why they
are safe in the bundle and in plain CI variables.

**Secret — backend runtime (Openship project env) + CI secrets:**

| Variable | Purpose |
|----------|---------|
| `DATABASE_URL` | Supabase Postgres connection string (Settings → Database) |
| `SUPABASE_SERVICE_ROLE_KEY` | Backend-only Supabase access (Settings → API) |
| `SUPABASE_JWT_SECRET` | Validate Supabase JWTs ([ADR-0020](adr/adr-0020-supabase-auth.md); Settings → API) |
| `OPEN_ROUTER_API_KEY` | LLM gateway ([ADR-0019](adr/adr-0019-openrouter-privacy-routing.md)); a GitHub Actions **secret**, not a variable |
| `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`, `R2_ENDPOINT` | Cloudflare R2 |

## Resourcing

`ted106` (8 GB / 2 vCPU) now hosts **only the app** — comfortable, since the database's
compute is Supabase's problem (Cloud). The limits to watch are on the **Supabase free
tier**:

- ~**500 MB** database — embeddings are what grow it; prune/trim as needed,
- **1 GB** Storage — unused; files are on the `files` volume on `ted106` until the R2
  adapter lands,
- the project **pauses after ~7 days idle** (one click to resume) — a personal
  weekly-session tool will hit this occasionally.

## Backups

- **Database:** Supabase Cloud's own backups (free tier is limited — no PITR), plus a
  periodic off-box `pg_dump` as the real safety net; migrations are versioned
  ([ADR-0013](adr/adr-0013-postgres-for-local-and-hosted.md) IMP-002).
- **Files:** none yet. Uploads, portraits and map images live only on the `files` Docker
  volume on `ted106`; R2 bucket versioning applies once the R2 `FileStore` adapter replaces
  local disk. Until then, copy the volume off the box by hand.

## Status (2026-12-15)

- **Supabase Cloud:** project live, pgvector enabled.
- **`ted106`:** runs the app through Openship; v1.7.0 is the latest release.
- **Releases:** release-please tags a version on merge of its PR; the release workflow
  deploys through Openship ([setup-guide.md](setup-guide.md#releases)).
- **Files:** local `files` volume; the R2 adapter is not built.
- **wizard-vault:** not wired (below).

## wizard-vault (shared vault)

The shared vault is a separate service, deployed from its own repository through
Openship, and served at `https://wizard-vault.app/mcp` ([ADR-0029](adr/adr-0029-wizard-vault-service.md)).
Quillbert will read it with its own client token. **Not wired yet:** no Quillbert code
reads these variables at v1.7.0, so setting them has no effect.

| Env var | Where | Notes |
|---------|-------|-------|
| `WIZARD_VAULT_URL` | Openship secret | `https://wizard-vault.app/mcp` |
| `WIZARD_VAULT_TOKEN` | Openship secret | a client token made for Quillbert in the vault UI; empty disables the vault |

Once wired: if the vault is unreachable, the assistant answers from the campaign and the GM library, with a
note. Arkon, evaluated before it (#95), was removed from `ted106` on 2026-10-23.

## Notes / risks

- Openship's control plane lives on the **Mac** — fine for a solo maintainer, but deploys
  and management need the Mac on (the running app on `ted106` does not).
- Mikrus is best-effort hosting (no SLA); `ted106` is an unprivileged LXC.
- The Supabase free-tier **pause** and **500 MB** cap are the limits most likely to bite.

## References

- [ADR-0018](adr/adr-0018-hosted-first-local-v2.md) — hosted-first MVP
- [ADR-0013](adr/adr-0013-postgres-for-local-and-hosted.md) — PostgreSQL store and the `FileStore` port
- [ADR-0021](adr/adr-0021-gemini-embeddings-via-openrouter.md) — embeddings / `pgvector`
- [ADR-0019](adr/adr-0019-openrouter-privacy-routing.md) — OpenRouter provider and the API key
- [ADR-0020](adr/adr-0020-supabase-auth.md) — Supabase Auth (supersedes ADR-0008)
- [hosting-survey.md](hosting-survey.md) — 2026-10-19 prices for a host that could also run a trace UI. Not a decision
