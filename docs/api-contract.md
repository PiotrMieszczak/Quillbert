# API Contract

Base path `/api/v1`. JSON throughout, except the assistant stream (SSE) and uploads
(multipart). All resources except campaigns, the GM's library and MCP servers are scoped
to a campaign and enforce that scope server-side (BND-003); those three are scoped to the
caller.

## Status at v1.7.0

| Section | Status |
|---------|--------|
| Auth, Campaigns, Documents, My library, Characters, Sheets (`GET`, `PUT`; draft Planned), Factions, Maps, Relationships, Quests, Regions, MCP servers | Built |
| Assistant | Built for conversations and messages; tool events beyond retrieval are Planned |
| Search (`/search`) | Planned; retrieval runs inside the assistant turn, not as a route |
| Settings | Planned (PR #210) |

## Conventions

- IDs are integers except `campaign.id`, an opaque string (random, not derived from the name)
- All endpoints require a Supabase bearer token (see Auth)
- Timestamps are ISO 8601 UTC
- Errors: `{ "detail": "message" }` with a conventional status code
- Collections return bare arrays; v1 has no pagination (single-user scale)

## Auth

Identity is **Supabase Auth** ([ADR-0020](adr/adr-0020-supabase-auth.md)). The SPA signs
in, signs up, resets passwords and does Google OAuth against Supabase directly
(`supabase-js`); **this API has no `/auth/*` endpoints** and mints no tokens.

The SPA sends the Supabase access token on every request:

```
Authorization: Bearer <access_token>
```

The backend verifies it against the project's JWKS (`<SUPABASE_URL>/auth/v1/.well-known/jwks.json`):
signature, `exp`, `iss` = `<SUPABASE_URL>/auth/v1`, `aud` = `authenticated`, and a `sub`.
A missing, malformed, expired or foreign token returns `401` with
`WWW-Authenticate: Bearer`. With `SUPABASE_URL` unset the backend still boots but returns
`401` everywhere (fail closed).

Password-reset requests (AC-011) are answered by Supabase, which does not reveal whether an
address is registered; the SPA shows the same message either way.

**Every endpoint requires a valid token** and is scoped to the authenticated user.
Unauthenticated requests return `401`; requesting another user's resource returns `404`,
not `403` — a `403` confirms the resource exists.

## Version

`GET /version` → `{ "version": "1.17.0" }`, the release the server runs (#330). The page asks on
load and when its tab is shown again, and offers a reload when the server is on a later one.

## Campaigns

| Method | Path | Purpose |
|--------|------|---------|
| Method | Path | Purpose | Status |
|--------|------|---------|--------|
| `GET` | `/campaigns` | The caller's campaigns for the picker, most recently played first, then newest | Built |
| `POST` | `/campaigns` | Create — `name` and `systemId` required | Built |
| `GET` | `/campaigns/{id}` | Single campaign | Built |
| `POST` | `/campaigns/{id}/image` | Set or replace the banner (multipart, field `file`) | Built |
| `GET` | `/campaigns/{id}/image` | The banner bytes | Built |
| `PATCH` | `/campaigns/{id}` | Rename, change tint | Planned |
| `DELETE` | `/campaigns/{id}` | Delete campaign and all contents | Planned |

```jsonc
// POST /campaigns
{ "name": "Ashfall Reach", "systemId": "dnd-2014", "tint": "#EF7777" }
// 201
{ "id": "3f0c9a…", "name": "Ashfall Reach",
  "system": { "id": "dnd-2014", "name": "D&D 2014" },
  "tint": "#EF7777", "imageUrl": null, "sessionCount": 0, "lastPlayedAt": null }
```

- A missing `systemId` is a `422` (request validation); an unknown one is a `422` with
  `{ "detail": "unknown system '…'" }`.
- `name` is trimmed and whitespace-collapsed; empty or over 120 characters is a `400`.
- `tint` is optional (default `#E8B87A`) and must be `#RRGGBB`, else `400`. The SPA picks it
  from the system: D&D 2014 `#EF7777`, D&D 2024 `#E8B87A`, Traveller 2e `#7BA3D6`.
- `sessionCount` counts the campaign's sessions and `lastPlayedAt` is the newest one's date
  (`null` without sessions). The list comes last played first.
- Every campaign belongs to the caller (DEC-005). Another user's campaign is a `404`, here
  and on every route under `/campaigns/{id}/…` (documents, conversations).

**Banner.** `POST /campaigns/{id}/image` accepts PNG, JPEG or WebP, judged by the bytes,
up to 10 MB: anything else is `415`, larger is `413`. It answers `200` with the campaign.
Replacing a banner deletes the old file. `imageUrl` is the API path of the image with a
version query (`/api/v1/campaigns/{id}/image?v=…`) that changes with each upload, so the
response may be cached forever. It needs the bearer token like any other route, so the SPA
fetches it and shows it from a blob URL rather than pointing an `<img>` at it.

`GET /systems` — the systems the add-campaign picker offers, by name.

```jsonc
// GET /systems
[{ "id": "dnd-2014", "name": "D&D 2014", "crucible": "dnd5e" },
 { "id": "dnd-2024", "name": "D&D 2024", "crucible": "dnd5e" },
 { "id": "traveller-2e", "name": "Traveller 2e", "crucible": "traveller" }]
```

`crucible` names the stat block Crucible fights the system with, or is null when it has no
rules pack for it ([ADR-0041](adr/adr-0041-combat-rules-packs.md)); a campaign's `system`
carries it too.

## Documents

| Method | Path | Purpose |
|--------|------|---------|
| `GET` | `/campaigns/{cid}/documents` | List with status and progress |
| `POST` | `/campaigns/{cid}/documents` | Upload (multipart) — returns `202` |
| `GET` | `/campaigns/{cid}/documents/{id}` | Single document, for polling |
| `POST` | `/campaigns/{cid}/documents/{id}/retry` | Re-run a failed extraction |
| `DELETE` | `/campaigns/{cid}/documents/{id}` | Remove document, chunks, and index rows |
| `POST` | `/campaigns/{cid}/documents/{id}/review` | Check an adventure for plot hooks and plot holes; stores nothing |
| `POST` | `/campaigns/{cid}/documents/{id}/adventure` | A checked adventure in parts, with picked fixes worked in; stores nothing |

```jsonc
// GET /campaigns/ashfall/documents
[
  { "id": 1, "filename": "Core Rulebook v3.pdf", "kind": "PDF", "pageCount": 412,
    "meta": "stat blocks · rules", "status": "indexed", "progress": 100, "error": null },
  { "id": 3, "filename": "Bestiary — Regional.pdf", "kind": "PDF", "pageCount": 156,
    "meta": "extracting stat blocks", "status": "processing", "progress": 64, "error": null }
]
```

`POST` takes one multipart field, `file`. It accepts `.pdf`, `.md`, `.txt` and `.docx`
(not legacy `.doc`), checked by extension **and** by the file's first bytes, up to
`MAX_UPLOAD_MB` (default 200). A bare file name is kept; any client path is dropped.

| Status | When |
|--------|------|
| `202` | New document, `status: "queued"`, `progress: 0` |
| `200` | Uploading a file whose `sha256` already exists in the campaign returns the existing document and stores nothing new (ADR-0021 IMP-003) |
| `400` | Empty file, missing or over-long file name |
| `413` | Larger than the limit |
| `415` | Unsupported extension, or content that does not match it |
| `422` | No `file` part in the request |

A document is only visible inside its campaign: another campaign's id answers `404`, and
the same bytes in two campaigns are two documents.

### Checking an adventure ([ADR-0053](adr/adr-0053-adventure-review.md))

`POST …/documents/{id}/review` takes `{"pageFrom": 3, "pageTo": 40}`, both optional, and reads
every indexed passage in that range. The id may be one of the campaign's documents or one in
the caller's library.

```jsonc
{ "documentId": 4, "filename": "The Drowned Bell.pdf", "meta": "62 passages · 2 unreadable",
  "scenes": [{ "title": "The ferryman's price",
               "at": { "text": "Osric counts your coins twice…", "pageFrom": 8, "pageTo": 8, "heading": "Scene 2" },
               "start": 4120 }],
  "hooks": [{ "title": "The missing brother", "kind": "social", "draw": "Mira begs for help.",
              "missing": "No link to a character.", "quote": { … } }],
  "holes": [{ "kind": "contradiction", "scene": 0, "problem": "…", "quotes": [{ … }, { … }], "idea": "…" }],
  "endings": [{ "title": "The rope is cut", "quote": { … } }],
  "ideas": ["…"] }
```

- `kind` of a hook: `combat`, `exploration`, `investigation`, `social`; of a hole:
  `contradiction`, `motive`, `one_way`, `dead_end`, `timing`. Holes come worst first; `scene`
  is a position in `scenes`, or `null`.
- Every quote is the file's own text. A scene's `text` runs to the next scene, up to 3,000
  characters; `start` is where it opens in the text read, for the call below. `idea` and `ideas` are the model's, never facts.
- `400`: not indexed yet, no text on those pages, or more than 600,000 characters (the detail
  gives the length). `429` after three a minute. All before the model is called.
- **The answer takes a minute or more.** Spaces are sent before the JSON to keep the
  connection open, so a failure of the model arrives as `{"error": "…"}` with status `200`.

### Making it an adventure ([ADR-0057](adr/adr-0057-upgrading-a-checked-adventure.md))

`POST …/documents/{id}/adventure` takes the pages and the `scenes` of the check, and only the
fixes the GM ticked:

```jsonc
{ "pageFrom": null, "pageTo": null,
  "scenes": [{ "title": "The ferryman's price", "start": 4120 }],
  "fixes": [{ "problem": "…", "idea": "…" }] }
```

```jsonc
{ "outline": {
    "title": { "text": "The Drowned Bell", "at": { "pageFrom": 1, "pageTo": 1, "heading": null } },
    "premise": { … }, "background": { … }, "timeline": null, "levels": { … }, "place": null,
    "opening": "…", "isOpeningCut": false,
    "scenes": [{ "title": "…", "at": { … }, "purpose": "Obstacle", "summary": "…", "readAloud": "…",
                 "words": "…", "isCut": false }],
    "characters": [{ "name": "Osric Vane", "role": "the ferryman" }], "factions": [] },
  "changes": [{ "fixes": [0], "part": "summary", "scene": 1, "title": null, "text": "…" }] }
```

- `outline` holds what the file says. A part with `"at": null` is not in the file in those words, so
  the page marks it as an idea. `scenes` are the ones sent, each with the file's own `words` (up to
  19,800 characters; `isCut` says the end is left out). `opening` is the text before the first.
- `changes` are ideas. `part` is `premise`, `background`, `timeline`, `summary`, `read_aloud` or
  `scene` (a new one, after position `scene`, or first when that is `null`). `text` is the whole part
  as it reads with the fixes in; `fixes` are positions in the list sent.
- For the document of an adventure written here, `scenes` is ignored, `outline` is `null`, and at
  least one fix is needed.
- Errors, the limit (shared with the check) and the spaces before the JSON are as above.

### My library ([ADR-0027](adr/adr-0027-layered-knowledge-admin-vault.md))

The same document shape on one more shelf, outside any campaign. Research in a campaign
also searches its owner's library documents for the campaign's system. The shared vault is
wizard-vault, read over MCP during retrieval ([ADR-0029](adr/adr-0029-wizard-vault-service.md)),
not a shelf here.

| Method | Path | Who | Purpose |
|--------|------|-----|---------|
| `GET` | `/library/documents` | the caller | Their own library |
| `POST` | `/library/documents` | the caller | Upload: `file`, `systems` (comma-separated system ids; empty = all) |
| `DELETE` | `/library/documents/{id}` | the caller | Remove; another GM's id is `404` |

An unknown system id is `400`. Library documents carry `"systems": [...]` in the response;
campaign documents have `[]`.

`DELETE` answers `204` with no body and removes the row and its stored file (chunks and
index rows go with it once extraction exists). A missing id, or one from another campaign,
is `404`. Afterwards the same bytes can be uploaded again as a new document.

Upload returns `202 Accepted` immediately with `status: "queued"`. The client polls this
list while any document is `queued`, `processing`, or `awaiting_ocr`, then stops (PRIN-003 — upload never
blocks).

`title` is set for a saved note and `null` for every file.

## Notes

A note the GM keeps is a campaign document with a title ([ADR-0061](adr/adr-0061-notes-are-read-and-edited.md)). It is listed and deleted
under `/documents`.

| Method | Path | Purpose |
|--------|------|---------|
| `POST` | `/campaigns/{cid}/notes` | Save a note: `{"title", "text"}`. `202`, or `200` with the note the campaign already had |
| `GET` | `/campaigns/{cid}/notes/{id}` | The note with its whole text. `404` for a document that is not a note |
| `PUT` | `/campaigns/{cid}/notes/{id}` | Replace it: same body |

```jsonc
{ "id": 41, "filename": "note-the-abbey-bell.md", "title": "The abbey bell", /* …the document's fields */
  "text": "It is cracked.", "savedAt": "2027-01-02T10:00:00Z" }
```

The title has 1 to 120 characters on one line, the text 1 to 20,000 (`400`). A `PUT` stores the
new version, lets older replies keep the passage they cited, then removes the old one, so the
answer has a **new id** and the old one is `404`. Text that another document already holds is
`409`, and the note stays as it was. A `PUT` that changes nothing returns the note as it is.

## Search

| Method | Path | Purpose |
|--------|------|---------|
| `GET` | `/campaigns/{cid}/search?q=` | Hybrid search over indexed chunks — keyword + vector, RRF-fused |

```jsonc
[{ "chunkId": 812, "documentId": 1, "filename": "Core Rulebook v3.pdf",
   "heading": "Opportunity Attacks", "pageFrom": 195, "pageTo": 195,
   "snippet": "…when a hostile creature <mark>leaves your reach</mark>…",
   "score": 0.0312, "matchedBy": ["keyword", "vector"] }]
```

`score` is the fused RRF score, not a keyword rank — it is comparable between results of
one query, not across queries. `matchedBy` says which retriever(s) surfaced the chunk,
which is what makes a bad result diagnosable (ADR-0021 NEG-002).

An empty array means nothing cleared the relevance floor. That is a real answer, not an
error: the assistant says the material does not cover it rather than answering from weak matches (AC-003).

## Characters

Covers NPCs and player characters; `isPlayer` selects the list.

| Method | Path | Purpose |
|--------|------|---------|
| `GET` | `/campaigns/{cid}/characters?isPlayer=&relationship=&q=&cursor=&limit=` | Filtered page |
| `POST` | `/campaigns/{cid}/characters` | Create |
| `GET` | `/campaigns/{cid}/characters/{id}` | Detail with connections |
| `PATCH` | `/campaigns/{cid}/characters/{id}` | Update |
| `DELETE` | `/campaigns/{cid}/characters/{id}` | Delete |
| `POST` | `/campaigns/{cid}/characters/{id}/portrait` | Multipart upload |
| `GET` | `/campaigns/{cid}/characters/{id}/portrait/prompt` | Suggested description for a generated portrait |
| `POST` | `/campaigns/{cid}/characters/{id}/portrait/generate` | Generate a draft portrait (not saved) |

```jsonc
{ "id": 4, "name": "Brother Cael", "role": "Human Cleric", "level": 5,
  "isPlayer": true, "relationship": "ally", "location": "The Party",
  "disposition": "Steadfast", "species": "Human", "appearance": "Grey-robed, lamp in hand.",
  "voice": "Soft, unhurried; blesses every sentence.",
  "lastSeen": "Session 13",
  "stats": { "abilities": { "STR": 14, "WIS": 17 }, "combat": { "AC": 18, "HP": 47 } },
  "tags": ["Healer", "Faith"],
  "quote": "The Light does not ask who deserves it.",
  "notes": "Ties the party to Mother Ansel's temple faction.",
  "bio": "Raised in the temple orphanage at Ashfall…",
  "portraitUrl": null, "portraitGenerated": false,
  "playerProfile": { "playerName": "Jordan Kim", "class": "Cleric (Light)",
                     "race": "Human", "background": "Acolyte", "xp": "6,500",
                     "pronouns": "they/them", "bonds": "Sworn to the temple…" },
  "connections": [{ "targetType": "character", "targetId": 7,
                    "name": "Mother Ansel", "kind": "ally" }] }
```

The list is paged, because a campaign holds many NPCs. It answers
`{ "items": [...], "nextCursor": "…" | null }`, ordered by name (case-insensitive) and
then id. Pass `nextCursor` back as `cursor` for the next page; a malformed cursor is a
`400`. `limit` is 1–200 (default 50), and `q` matches part of the name, ignoring case.
Each item is the card's slim row: `id`, `name`, `isPlayer`, `relationship`, `role`,
`level`, `location`, `tags`, `portraitUrl` and `playerProfile`. `stats`, `notes`, `bio`,
`quote` and `connections` come only with the detail.

`name` is cleaned like a campaign name (`400` when empty or over 120 characters). Tags
are trimmed and de-duplicated, at most 20 of 40 characters each. `level` is 0–99, and a
`playerProfile` on an NPC is a `400`; a player without one gets an empty profile.

`PATCH` changes only the fields sent: an omitted field keeps its value, and one sent as
`null` is cleared. `name`, `isPlayer`, `relationship`, `stats` and `tags` cannot be
cleared (`400`). The same rules as create apply. Setting `isPlayer: false` demotes a
player and drops its `playerProfile`; setting it to `true` promotes an NPC, which gets an
empty profile unless one is sent. `DELETE` answers `204`.

The portrait is a PNG, JPEG or WebP of at most 10 MB, checked by its bytes (`415`
otherwise). `POST …/portrait` replaces any earlier one and answers the character; its
`portraitUrl` carries a version, so a cached image is never stale. `GET …/portrait` serves
the bytes to the campaign's owner only. Deleting the character deletes the file.
An optional form field `generated=true` marks the upload as an accepted AI draft, and the
detail then carries `portraitGenerated: true` so the page can mark it; any later upload
without it clears the mark.

**Generated portraits** (ADR-0036). `GET …/portrait/prompt` answers
`{ "description": "An elderly human woman in grey robes …", "style": "painterly",
"styles": ["painterly", "ink", "watercolour"] }`: a starting physical description in
English, written by the chat model (prompt `look`) from the character's species,
appearance, role and story, and up to four passages found for "<species> appearance" in the
campaign and the GM's library (#234). Never from `notes`. If the model fails, the saved
`appearance`, else the saved fields, stand in. `POST …/portrait/generate` takes `{ "description", "style" }`; the image prompt also names
the campaign's game system, so the image follows its genre,
and answers `{ "image": "data:image/png;base64,…", "mediaType": "image/png", "model": "…" }`.
Nothing is stored: the GM keeps a draft by uploading it to `…/portrait` with
`generated=true`. A blank description, one over 1,000 characters or an unknown style is
`400`; the model declining the description is `422`; the provider failing is `502`. Each
user may generate `IMAGE_DAILY_PER_USER` images per UTC day and all users together spend
at most `IMAGE_DAILY_USD`; past either the answer is `429`. A refused or failed
generation does not count.

`notes` is GM-private and excluded from assistant context by default (DEC-004).

`stats` is keyed by section and field of the campaign system's sheet, and a write that
does not fit the sheet answers `422`. Without a sheet it is a free object (DEC-002).

### Sheets ([ADR-0030](adr/adr-0030-sheet-schemas.md))

| Method | Path | Who | Purpose |
|--------|------|-----|---------|
| `GET` | `/systems/{systemId}/sheet` | any GM | The system's sheet; `404` when none is saved |
| `POST` | `/admin/sheets/{systemId}/draft` | admin | A draft from the vault's rules, with sources; nothing saved |
| `PUT` | `/admin/sheets/{systemId}` | admin | Save the reviewed sheet; `422` if it does not validate |

A GM token gets `403` on both admin routes.

Built so far: `GET` and `PUT`. The draft route waits for the vault source (#125), so until
then an admin writes the sheet by hand. `PUT` replaces the system's one sheet and answers
`404` for an unknown system. In `stats`, a field may be left out or `null`; an unknown
section or field, a wrong type or an out-of-range number is the `422`. `PATCH` checks
`stats` only when it sends them, so a character saved under an older sheet stays editable
(ADR-0030 NEG-002).

```jsonc
// GET /systems/traveller-2e/sheet
{ "systemId": "traveller-2e",
  "sections": [
    { "key": "characteristics", "label": "Characteristics", "fields": [
      { "key": "STR", "label": "Strength", "type": "int", "min": 0, "max": 15 } ] },
    { "key": "skills", "label": "Skills", "fields": [
      { "key": "skills", "label": "Skills", "type": "list", "itemFields": [
        { "key": "name", "label": "Skill", "type": "text" },
        { "key": "speciality", "label": "Speciality", "type": "text" },
        { "key": "level", "label": "Level", "type": "int", "min": 0, "max": 4 } ] } ] } ],
  "sources": [{ "documentId": "5dfa7907-…", "headingPath": ["…", "10. Character creation"] }] }
```

## Factions

| Method | Path | Purpose |
|--------|------|---------|
| `GET` | `/campaigns/{cid}/factions` | List |
| `POST` | `/campaigns/{cid}/factions` | Create |
| `GET` | `/campaigns/{cid}/factions/{id}` | Detail with members and connections |
| `PATCH` | `/campaigns/{cid}/factions/{id}` | Update |
| `DELETE` | `/campaigns/{cid}/factions/{id}` | Delete |
| `PUT` | `/campaigns/{cid}/factions/{id}/members` | Replace membership (character ids) |

```jsonc
{ "id": 2, "name": "The Pale Court", "relationship": "enemy", "type": "Hidden cabal",
  "influence": "High", "reach": "Old Quarter", "motto": "We keep the light.",
  "goal": "Unseat the council", "notes": "Do not reveal before Session 15" }
```

Built: list, create, detail, update and delete; members and connections are not yet. The
list is unpaged, ordered by name (case-insensitive) then id, and carries every field. Only
`name` is required; `relationship` defaults to `neutral`. `PATCH` changes only the fields
sent, `null` clears one, and `name` and `relationship` cannot be cleared (`400`). `notes`
is GM-private, as on a character (DEC-004).

## Maps

The campaign atlas ([ADR-0032](adr/adr-0032-gm-reference-atlas.md)). GM-only.

| Method | Path | Purpose |
|--------|------|---------|
| `GET` | `/campaigns/{cid}/maps` | List |
| `POST` | `/campaigns/{cid}/maps` | Create, body `{ "name" }` |
| `GET` | `/campaigns/{cid}/maps/{id}` | One map |
| `PATCH` | `/campaigns/{cid}/maps/{id}` | Rename, body `{ "name" }` |
| `DELETE` | `/campaigns/{cid}/maps/{id}` | Delete with its image, markers and source document |
| `POST` | `/campaigns/{cid}/maps/{id}/image` | Set or replace the image (multipart `file`) |
| `GET` | `/campaigns/{cid}/maps/{id}/image` | The image bytes, to the owner only |
| `GET` `POST` | `/campaigns/{cid}/maps/{id}/markers` | List, create |
| `PATCH` `DELETE` | `/campaigns/{cid}/maps/{id}/markers/{markerId}` | Update, delete |
| `GET` | `/campaigns/{cid}/maps/tags` | Every tag on the campaign's markers, sorted, as `["inn", "town"]` |

```jsonc
// map
{ "id": 3, "name": "The Vale", "imageUrl": "/api/v1/campaigns/ashfall/maps/3/image?v=1a2b3c4d" }
// marker
{ "id": 9, "x": 0.25, "y": 0.5, "title": "Salt Gate", "description": "The east gate.",
  "notes": "Trapped", "icon": "castle", "color": "#aa0000", "tags": ["town", "port"],
  "targetType": "faction", "targetId": 2 }
```

Maps list by name (case-insensitive) then id; markers by id, unpaged. The image
follows the banner and portrait rules (PNG, JPEG or WebP by its bytes, `415` otherwise)
with its own cap of 25 MB (`413`); it is stored as uploaded, and replacing it keeps every
marker (ADR-0033). `imageUrl` is `null` until an image is set.

`x` and `y` are fractions of the image, 0 to 1 (`400` outside). `title` is required.
`color` is `#rrggbb`. `tags` follows a character's tags: trimmed, de-duplicated, at most 20 of 40 characters
(`400`). `targetType` is
`character`, `faction`, `map` or `region` and is sent together with `targetId`, which must exist in
the campaign (`400`). Deleting the target clears the link. `PATCH` changes only the fields sent and `null` clears one; `x`, `y`, `title` and
`tags` cannot be cleared (`400`); send `[]` to remove every tag. `notes` is GM-private (DEC-004).

Marker titles and descriptions are written to one campaign document per map,
`map-<slug>.md`, rebuilt when they change and listed among the campaign's documents
(ADR-0034). `notes` is never written to it.

## Relationships

| Method | Path | Purpose |
|--------|------|---------|
| `GET` | `/campaigns/{cid}/relationships` | All connections, by id |
| `GET` | `/campaigns/{cid}/graph` | The mind map: every record, connection and link in one read |
| `PUT` | `/campaigns/{cid}/graph/spots` | Where the GM put the cards (`204`) |
| `POST` | `/campaigns/{cid}/relationships` | Connect two records |
| `PATCH` | `/campaigns/{cid}/relationships/{id}` | Change `kind` or `label` |
| `DELETE` | `/campaigns/{cid}/relationships/{id}` | Remove |

```jsonc
// POST body; the reply adds "id"
{ "source": { "type": "character", "id": 4 }, "target": { "type": "faction", "id": 2 },
  "kind": "enemy", "label": "hunted by the court" }
```

`type` is `character`, `faction`, `quest` or `region`, and both records must be in the
campaign (`400`). `kind` defaults to `neutral`; `label` is optional, trimmed, at most 120
characters. A connection has no direction: the reply may give the ends the other way round.
A record cannot be connected to itself (`400`), and a pair that is connected already is a
`409`. `PATCH` changes only the fields sent; `null` clears `label` and is refused for `kind`
(`400`), and the ends cannot be changed. Deleting a record deletes its connections
([ADR-0048](adr/adr-0048-record-connections.md)).

```jsonc
// GET /campaigns/{cid}/graph
{ "nodes": [{ "type": "character", "id": 4, "name": "Brother Cael", "isPlayer": false,
              "role": "Healer", "relationship": "ally", "status": null, "regionKind": null,
              "x": 120.5, "y": -40 }],
  "edges": [{ "id": 12, "source": { "type": "character", "id": 4 },
              "target": { "type": "faction", "id": 2 }, "kind": "enemy", "label": null }],
  "links": [{ "source": { "type": "quest", "id": 1 },
              "target": { "type": "character", "id": 4 }, "kind": "giver" }] }
// PUT /campaigns/{cid}/graph/spots
{ "spots": [{ "type": "character", "id": 4, "x": 120.5, "y": -40 }] }
```

`edges` are the saved connections. `links` are fields of the `source` record, changed there:
`giver` and `place` of a quest, `subquest` (the source sits under the target) and `inside`
(a place in a place). `status` is set on quests, `regionKind` on places. `x` and `y` are
`null` until the GM moves a card. `PUT` changes only the cards sent, ignores a record that is
not in the campaign, and takes at most 5,000 with coordinates within ±100,000 (`422`)
([ADR-0050](adr/adr-0050-mind-map-page.md)).

## Quests

| Method | Path | Purpose |
|--------|------|---------|
| `GET` | `/campaigns/{cid}/quests?status=` | List in creation order, optionally one status tab |
| `POST` | `/campaigns/{cid}/quests` | Create, optionally with `parentQuestId` |
| `GET` | `/campaigns/{cid}/quests/{id}` | One quest |
| `PATCH` | `/campaigns/{cid}/quests/{id}` | Update fields, progress, or status |
| `DELETE` | `/campaigns/{cid}/quests/{id}` | Delete; its subquests move up to its parent |

```jsonc
{ "id": 4, "parentQuestId": 1, "title": "Bribe the archivist", "status": "inprogress",
  "summary": "Get the key copies.", "description": "The archivist keeps copies of every key.",
  "reward": "A copy of the vestry key", "notes": "The archivist is the thief.",
  "stepsDone": 1, "stepsTotal": 3, "giverCharacterId": 7, "regionId": 3,
  "adventureId": 5 }
```

Only `title` is required; `status` defaults to `available`, both counters to `0`.
`stepsTotal` is 0 to 99 (`422`) and `0` means untracked; `stepsDone` must not exceed it
(`400`). `parentQuestId` and `giverCharacterId` must exist in the campaign (`400`), and a
quest cannot sit under itself or its own subquest (`400`). Deleting the giver clears
`giverCharacterId`. `PATCH` changes only the fields sent and `null` clears one; `title`,
`status`, `stepsDone` and `stepsTotal` cannot be cleared (`400`). `regionId` is where it happens
(Regions below), and `adventureId` the adventure it is part of (Adventures below). Status transitions,
including Reactivate from `failed` or `inactive` back to `inprogress`, are ordinary
`PATCH` calls on `status`, as is +1 step on `stepsDone`. `notes` is GM-private (DEC-004).

## Regions

| Method | Path | Purpose |
|--------|------|---------|
| `GET` | `/campaigns/{cid}/regions` | Every place in creation order; the page builds the tree |
| `POST` | `/campaigns/{cid}/regions` | Create, optionally with `parentRegionId` |
| `GET` | `/campaigns/{cid}/regions/{id}` | One place |
| `PATCH` | `/campaigns/{cid}/regions/{id}` | Update fields |
| `DELETE` | `/campaigns/{cid}/regions/{id}` | Delete; the places inside move up to its parent |

```jsonc
{ "id": 3, "parentRegionId": 2, "name": "The Old Quarter", "kind": "district",
  "isNotable": true, "summary": "Crooked streets around the Temple of Ash.",
  "description": "Leaning houses of black stone.", "readAloud": "The street narrows…",
  "notes": "The Pale Court owns half the Quarter.", "tags": ["Urban"] }
```

Only `name` is required; `kind` defaults to `site` (an unknown kind is `422`), `isNotable`
to `false`. `parentRegionId` must exist in the campaign, and a place cannot sit inside
itself or anything under it (`400`). `PATCH` changes only the fields sent and `null`
clears one; `name`, `kind`, `isNotable` and `tags` cannot be cleared (`400`). Deleting a
place clears `regionId` on its quests, and on adventures and their scenes. `notes` is GM-private (DEC-004). A quest's
`regionId` (Quests above) must be a place in the campaign (`400`).

## Adventures

| Method | Path | Purpose |
|--------|------|---------|
| `GET` | `/campaigns/{cid}/adventures` | Every written adventure, whole, newest first |
| `POST` | `/campaigns/{cid}/adventures` | Create |
| `PATCH` | `/campaigns/{cid}/adventures/{id}` | Update fields; a list sent is replaced whole |
| `DELETE` | `/campaigns/{cid}/adventures/{id}` | Delete with its hooks, scenes and source; quests, people and places stay |

```jsonc
{ "id": 5, "title": "Low Tide", "status": "ready", "levelRange": "4 to 6", "regionId": 3,
  "premise": "The tide stopped going out.", "background": "Maerwyn sold it.",
  "timeline": "Night one: the wells turn salt.", "notes": "Bring the handout.",
  "endings": ["The bell sinks"],
  "hooks": [{ "id": 8, "text": "A widow asks for help.", "kind": "social",
              "motivation": "Duty", "isProactive": true }],
  "scenes": [{ "id": 12, "title": "The ambush", "purpose": "Setback", "summary": "Rocks fall.",
               "readAloud": "The path narrows…", "gmNotes": "Yae pays them.",
               "regionId": null, "isOptional": false }],
  "characters": [{ "id": 7, "role": "the client" }], "factions": [],
  "sourceDocumentId": 31 }
```

Only `title` is required; `status` defaults to `draft` and a hook's `kind` to `social` (an
unknown word is `422`). The order of a list is its order on the page. In `PATCH`, a hook or scene
sent with its `id` keeps it, one without an `id` (or with one this adventure does not have) is
new, and one left out is removed. `null` clears a text or a place; the title, status and lists
cannot be cleared (`400`), but a list may be empty. At most 60 scenes, 20 hooks, 20 endings, and
60 characters and factions each. Every id must be in the campaign, and a character or faction
appears once (`400`). `notes` and `gmNotes` are GM-private (DEC-004) and never reach the
generated source `sourceDocumentId` ([ADR-0054](adr/adr-0054-written-adventures.md)); the check
of uploaded adventures reads that source too.

## Crucible ([ADR-0038](adr/adr-0038-combat-forecasting-prep-tool.md))

| Method | Path | Purpose |
|--------|------|---------|
| `GET` | `/campaigns/{cid}/encounters` | Saved encounters, newest change first |
| `POST` | `/campaigns/{cid}/encounters` | Save one (the GM's click, never a tool's) |
| `GET` | `/campaigns/{cid}/encounters/{id}` | One encounter |
| `PATCH` | `/campaigns/{cid}/encounters/{id}` | Change `name`, `posture` or `combatants` |
| `DELETE` | `/campaigns/{cid}/encounters/{id}` | Delete |
| `POST` | `/campaigns/{cid}/encounters/{id}/forecast` | Recompute its 1,000 fights from `baseSeed` |
| `POST` | `/campaigns/{cid}/encounters/{id}/replay` | One fight, `{ "index": 0..999 }` |
| `POST` | `/campaigns/{cid}/crucible/forecast` | Forecast an unsaved encounter |
| `POST` | `/campaigns/{cid}/crucible/replay` | Replay one fight of an unsaved encounter |
| `GET` | `/campaigns/{cid}/crucible/difficulty` | The SRD encounter budget; `null` where the system has none |

Saving, forecasting and replaying use the rules pack of the campaign's system, and answer
`400` when it has none or when a combatant lacks that pack's own values. Saved encounters
can always be listed and deleted.

```jsonc
// EncounterOut; the draft routes take { combatants, posture, seed } (+ index to replay)
{ "id": 4, "name": "Goblin ambush at the bridge", "posture": "conserve",
  "baseSeed": 31415, "engineVersion": "0.3",
  "combatants": [
    { "key": "maren", "name": "Maren", "side": "party", "count": 1, "ac": 18, "hp": 38,
      "attacks": [{ "name": "Mace", "toHit": 5, "damage": "1d6+2" }], "multiattack": 1,
      "multiattackFrom": "",             // "Fighter 17" when worked out, not typed
      "initiative": 0, "saves": { "WIS": 7 }, "spellAttack": 7, "spellDc": 15,
      "spellMod": 4, "level": 5, "spells": ["Sacred Flame", "Healing Word"],
      "slots": { "1": 4, "2": 3 }, "isPc": true, "features": [],
      "source": "sheet", "characterId": 12 },
    { "key": "goblin", "name": "Goblin", "side": "foes", "count": 4, "ac": 15, "hp": 10,
      "attacks": [{ "name": "Scimitar", "toHit": 4, "damage": "1d6+2" }],
      "features": ["Nimble Escape"], "cr": "1/4", "source": "idea" } ] }

// A Traveller combatant: `ac` and `hp` are null, and `traveller` holds its values. `skill`
// and `unarmed` are levels, -3 untrained; `damage` is 3D-3, 2D or D3
{ "key": "lena", "name": "Lena", "side": "party", "ac": null, "hp": null, "isPc": true,
  "traveller": { "strength": 7, "dexterity": 10, "endurance": 8, "intellect": 9,
    "protection": 3, "unarmed": -3,
    "weapons": [{ "name": "Rifle", "skill": 1, "melee": false, "damage": "3D" }] } }

// DifficultyOut (D&D 2024): XP a character by level [low, moderate, high]; per rating, its XP
// and the lowest and highest AC, HP and damage a turn of SRD creatures of about it
{ "budget": { "17": [4500, 7200, 11700], … }, "credit": "SRD 5.2.1, …",
  "creatures": [{ "cr": "17", "xp": 18000, "ac": [16, 20], "hp": [199, 356], "damage": [22, 135] }] }

// ForecastOut
{ "baseSeed": 31415, "fights": 1000, "engineVersion": "0.3", "engineChanged": false,
  "pack": "dnd5e-2024-slim", "wins": 994, "deaths": 38,
  "counts": { "clean": { "n": 588, "low": 0.557, "high": 0.618 }, "drop": {…},
              "death": {…}, "tpk": {…}, "stalled": {…} },
  "outcomes": ["clean", "drop", …],          // one per fight, in fight order
  "medianRounds": 4, "roundsLow": 3, "roundsHigh": 6,
  "kept": [{ "label": "Worst", "index": 417, "seed": 8812, "outcome": "death", "rounds": 6 }],
  "notModelled": ["Ilse: Wish", "opportunity attacks"],
  "leftOut": ["Ilse"],                       // party members short of some of their spells
  "assumptions": ["Nobody harms a character who is already down."],
  "spent": { "Ilse: Fireball": 1.74 } }      // average uses per fight

// FightOut (replay)
{ "seed": 8812, "outcome": "death", "rounds": 6,
  "order": [{ "key": "ilse", "initiative": 21 }],
  "events": [{ "round": 3, "actor": "Ogre", "kind": "action",
               "text": "Ogre uses Greatclub and hits Ilse for 13.",
               "dice": "d20 17 + 6 = 23 vs AC 13 · hit · 2d8+4 = 13",
               "options": [{ "label": "Greatclub → Ilse", "score": 26.1 }],
               "state": [{ "key": "ilse", "hp": 14, "status": "ok" }] }] }
```

`count` (1 to 20) makes identical foes, numbered Goblin 1 to Goblin 4. Up to 24 fighters
in all. `damage` is a dice expression (`2d8+4`, `1d6-1`, `5`, `3d6+4d6`, and Polish
`2k6+5`); a bad one, or a die with no sides, is `400`, as is a setup with an empty side.
Running a D&D fighter who has neither an attack nor a spell the pack can cast is `400` with
the name ([ADR-0044](adr/adr-0044-crucible-reads-sheets.md)); saving one is allowed.
`spells` may be in English or Polish; those the campaign's edition of the SRD has are cast,
by either side, from `slots`, and a foe's cantrips grow with its `level`
([ADR-0047](adr/adr-0047-crucible-spellcasting.md)). An event's `kind` is `action`, `heal`,
`down`, `death`, `fled`, `save`, `stable` or `ended` (a spell that stops). `cr` (`0`, `1/8`, `1/4`,
`1/2`, `1` to `30`, or null) sizes the fight and is not read by the engine
([ADR-0049](adr/adr-0049-encounter-difficulty.md)). `source` (`sheet`, `npc`, `idea`, `manual`) and
`characterId` only label where the values came from: saving an encounter never writes
to a character. Changing an encounter keeps `baseSeed` and moves `engineVersion` to the
current engine; `engineChanged` says a saved encounter last ran on another one. A
forecast stops after 5 s and reports the fights it ran in `fights`, and a GM runs one at
a time: a second while one is running is `429` (ADR-0039). Nothing
here is indexed or cited (BND-008). Kept fights: Typical, Worst, Best, First death.

## Sessions

| Method | Path | Purpose |
|--------|------|---------|
| `GET` | `/campaigns/{cid}/sessions` | List, newest first |
| `POST` | `/campaigns/{cid}/sessions` | Create |
| `PATCH` | `/campaigns/{cid}/sessions/{id}` | Update |
| `DELETE` | `/campaigns/{cid}/sessions/{id}` | Delete |
| `POST` | `/campaigns/{cid}/sessions/{id}/summary-draft` | Draft a summary from the saved log; stores nothing |

```jsonc
{ "id": 7, "title": "The Vaults Below", "playedOn": "2026-12-18", "duration": "3h 40m",
  "tags": ["Combat", "Discovery"], "summary": null, "log": "Went down through the vestry…" }
```

- `title` and `playedOn` are required on create. On `PATCH` an omitted field is kept and one
  sent as `null` is cleared; `title` and `playedOn` can't be cleared.
- Limits: `title` 120 characters, `duration` 40, `summary` 20,000, `log` 100,000. The text is
  plain text (DEC-019).
- Saving writes the text to a generated campaign document, so past sessions are cited
  alongside uploads (ADR-0034 method, [data-model.md](data-model.md#session)); deleting a
  session deletes that document. The document shows on the Documents list.
- `summary-draft` takes no body and reads the whole saved log
  ([ADR-0042](adr/adr-0042-session-summary-from-whole-log.md)). It answers
  `{"parts": [{"text": "They beat three wights.", "sources": [{"number": 2, "text": "Three ash wights…"}]}]}`:
  `sources` are the log's lines a part rests on, and a part with none is an idea. No log, or
  one over 60,000 characters, is a `400` that says so; a model failure is a `502`; six a
  minute per GM, then `429`. The GM saves with an ordinary `PATCH` of `summary`.

## Assistant

| Method | Path | Purpose |
|--------|------|---------|
| `GET` | `/campaigns/{cid}/conversations` | List |
| `POST` | `/campaigns/{cid}/conversations` | Start one |
| `GET` | `/campaigns/{cid}/conversations/{id}/messages` | History with citations |
| `POST` | `/campaigns/{cid}/conversations/{id}/messages` | Send; responds as SSE |

The send body is AG-UI's `RunAgentInput`, so any AG-UI client can drive the endpoint
(the panel uses `@ag-ui/client`'s `HttpAgent`). The server owns history and the prompt:
it reads **only the content of the last user message** and ignores client-sent history
and `state`. Of `tools` it reads only the names: a name on the server's UI tool list
(`open_character_draft`, `open_quest_draft`, `open_region_draft`,
`open_encounter_draft`, `set_posture`, `set_difficulty`, `reread_sheets`, `run_forecast`, `open_replay`, `open_session`,
`open_session_draft`, `edit_session_draft`, `summarise_session`, `set_panel_width`,
`show_portrait`, `open_map`, `link_marker`, `open_page`, `open_connection_draft`,
`edit_connection`, `review_document`, `show_finding`, `pick_fixes`, `open_adventure_draft`, `edit_adventure_draft`,
`open_mind_map`, `open_talk`, `open_note_draft`, `edit_note`) is offered to the model with the server's own
description and schema; any other is dropped
([ADR-0037](adr/adr-0037-ag-ui-frontend-tools.md)). Of `context` it reads six entries.
`{"description": "today", "value": "2026-12-27"}` is the GM's own calendar day, so "last
night" gets the right date; any other shape is dropped.
`{"description": "screen_view", "value": "<JSON>"}` says what the GM has open
([ADR-0046](adr/adr-0046-screen-awareness.md)):

```jsonc
{ "page": "npcs",        // npcs | players | factions | quests | regions | maps | sessions | documents | adventures | crucible | mindmap
  "recordId": 7,         // the open saved record, or null for the list
  "recordType": null,    // mindmap: character | faction | quest | region
  "markerId": null,      // maps: the selected marker
  "checking": false,     // adventures: recordId is a document being checked, not a written adventure
  "sceneId": null,       // adventures: the saved scene open in the written adventure
  "creating": false,     // a new record is being written there
  "unsaved": false,      // the open record has unsaved changes
  "filter": "ally" }     // npcs: relationship; quests: status; documents: campaign | notes | library;
                         // mindmap: the kinds shown and a quest status, comma-separated
```

It carries ids and known words only; anything else is dropped. The server reads the record
from the path's campaign, without GM notes (DEC-004), and an id the campaign does not have
adds nothing. The third entry is
`{"description": "crucible_view", "value": "<JSON>"}`, which the panel sends while
Crucible is open: encounter name, saved or not, party and foe names, posture, the
fight's SRD size with what stands out in it and the GM's rule it was sized by (`difficulty`), what
still keeps it from running (`missing`), the forecast's fights, outcome counts, fights with a PC death (wipes included), median
rounds, kept fights and Not modelled, and the fight being replayed. A forecast that is on
screen but was run on an earlier setup is sent with `"stale": true` and, in D&D, the posture
it ran on (`ranPosture`); `"forecast": null` means this setup has not been run, and the prompt
says so ([ADR-0045](adr/adr-0045-stale-forecast-in-view.md)). The server names
each outcome in words ("won but a PC died", "total party wipe"), so a reply cannot read
the death count as every death. Other keys and out-of-range values are dropped, and what is left
reaches the prompt as data under "On the game master's Crucible screen"
([ADR-0040](adr/adr-0040-crucible-ag-ui-tools.md)). The fourth is
`{"description": "review_view", "value": "<JSON>"}`, read only while the Adventures page is
open with `checking`, where `recordId` is the checked document: `{"checking": true}`, or the `holes` (`kind`,
`problem`, `idea`, `scene` title, `page`, `picked`), `hooks` (`title`, `missing`, `page`) and
`newHooks` (`idea`, `picked`) in the order on screen, and `making` (`making`, `made`, `failed`), up to 40 of each, cut short ([ADR-0053](adr/adr-0053-adventure-review.md)). The fifth,
`{"description": "npc_secret", "value": "on"}`, is read only in a talk: the NPC is given the
GM's notes on it ([ADR-0051](adr/adr-0051-npc-talks.md), DEC-004). The sixth, `{"description": "adventure_form", "value": "<JSON>"}`, is a written adventure's
form while it is new or has unsaved changes: `title`, `premise`, `background`, `timeline`, `endings`,
`hooks` (their text), `scenes` (`title`, `purpose`, `summary`, `readAloud`) and `openScene`, counted
from 1. It stands in place of the saved record, never holds GM notes, and is cut to that schema
([ADR-0054](adr/adr-0054-written-adventures.md)). Any other entry is ignored. `threadId`
must equal the conversation id in the path.

```jsonc
// POST .../conversations/12/messages   (Accept: text/event-stream)
{ "threadId": "12", "runId": "run-88",
  "messages": [{ "id": "u-1", "role": "user", "content": "How does grappling work?" }],
  "tools": [], "context": [], "state": null, "forwardedProps": {} }
  // One profile (ADR-0026): no mode field. Nothing in the body carries prompt text.

// GET .../messages → MessageOut[]
{ "id": 57, "role": "assistant", "content": "A grapple is … [S1]",
  "createdAt": "…", "toolLabel": "Searched 2 documents · 6 passages", "refused": false,
  "truncated": false, "filtered": false,
  "citations": [{ "label": "S1", "chunkId": 812, "documentId": 1,
                  "filename": "SRD 5.2.pdf", "pageFrom": 177, "heading": "Grappled",
                  "attribution": "SRD 5.2 · CC-BY-4.0" }] }
  // attribution: "My library" for a GM-library passage (ADR-0027), "External · {name}"
  // for a GM's MCP connection (ADR-0031), "Earlier version" for a map's text that a
  // later marker save replaced (ADR-0034); null for the campaign's own documents.
  // chunkId and documentId are null for an external or earlier-version passage.
  // toolLabel names connections too: "Searched 1 document · 1 connection · 4 passages",
  // with " · {name} not reached" for each connection that failed or was too slow.
  // refused: the reply opens with the refusal sentence ("Not in your material."), so the panel
  // offers next steps. English only; translated refusals are not flagged (v2).
  // truncated: the token ceiling cut the reply (finish_reason "length"); the panel says so.
  // filtered: the provider's content filter stopped it (finish_reason "content_filter", #341).
```

`GET /campaigns/{cid}/conversations` lists newest first. The panel opens the newest one, or
starts one on the first send.

**Talks with an NPC** ([ADR-0051](adr/adr-0051-npc-talks.md)) use the same routes.
`POST …/conversations` with `{ "mode": "research", "characterId": 7 }` starts a talk with
character 7 of this campaign (`404` for any other). `GET …/conversations?characterId=7`
lists that NPC's talks; without it the list holds only Quillbert's conversations. Each item
adds `characterId`, `firstLine` (the GM's first line), `lastLine` (the NPC's last spoken
line), `lines` (messages) and `checks` (replies that offered a check). A talk streams the
same events: the `search_documents` tool call, whose result is the list of what the NPC
was given ("Knows: record · GM secret · 2 connections · 3 passages (notes.md)"), then text,
never citations or UI tools.

**Streaming response.** `text/event-stream`, carrying
[AG-UI](https://docs.ag-ui.com/concepts/events) events in the protocol's own framing: one
`data:` line per event, a JSON object with a `type` field
([ADR-0009](adr/adr-0009-ag-ui-protocol.md)). The server encodes them with the
`ag-ui-protocol` package's `EventEncoder`; the panel decodes them with `@ag-ui/client`.
Neither side hand-writes event types. The protocol defines the schema; this contract
documents only what is product-specific.

```
data: {"type":"RUN_STARTED","threadId":"12","runId":"run-88"}

data: {"type":"TOOL_CALL_START","toolCallId":"t1","toolCallName":"search_documents"}

data: {"type":"TOOL_CALL_ARGS","toolCallId":"t1","delta":"{\"query\":\"How does grappling work?\"}"}

data: {"type":"TOOL_CALL_END","toolCallId":"t1"}

data: {"type":"TOOL_CALL_RESULT","messageId":"t1-result","toolCallId":"t1","content":"Searched 2 documents · 6 passages"}

data: {"type":"TEXT_MESSAGE_START","messageId":"57","role":"assistant"}

data: {"type":"TEXT_MESSAGE_CONTENT","messageId":"57","delta":"A grapple is"}

data: {"type":"TEXT_MESSAGE_END","messageId":"57"}

data: {"type":"CUSTOM","name":"dm.citation","value":{"label":"S1","chunkId":812,"documentId":1,"filename":"Core Rulebook v3.pdf","pageFrom":195,"heading":"Opportunity Attacks","attribution":null}}

data: {"type":"RUN_FINISHED","threadId":"12","runId":"run-88"}
```

**A refusal is flagged.** When the stored reply opens with the refusal sentence, a
`{"type":"CUSTOM","name":"dm.refused","value":{}}` frame comes before `RUN_FINISHED`, and the
message's history entry carries `"refused": true`.

**A cut-off reply is flagged.** When the provider stopped at the token ceiling
(`finish_reason: "length"`), a `{"type":"CUSTOM","name":"dm.truncated","value":{}}` frame comes
before `RUN_FINISHED`, and the message's history entry carries `"truncated": true`. When the
provider's content filter stopped it (`finish_reason: "content_filter"`), the frame is
`dm.filtered` and the entry carries `"filtered": true` (#341). Both hold for talks too.

On failure after `RUN_STARTED` (provider error, timeout, database error) the stream ends
with `{"type":"RUN_ERROR","message":"…","code":"provider_error"}` and no assistant message
is stored. Client disconnect closes the upstream provider stream.

**An NPC draft is a UI tool call.** An extracted NPC is not written. When the browser
offered `open_character_draft` and the model calls it, the call streams after the citations
and before `RUN_FINISHED`, with no `TOOL_CALL_RESULT`: the browser runs it
([ADR-0037](adr/adr-0037-ag-ui-frontend-tools.md), keeping [ADR-0011](adr/adr-0011-assistant-tools.md)'s proposal rule):

```
data: {"type":"TOOL_CALL_START","toolCallId":"call_1","toolCallName":"open_character_draft","parentMessageId":"57"}

data: {"type":"TOOL_CALL_ARGS","toolCallId":"call_1","delta":"{\"name\":\"Selma Varde\",\"role\":\"Port traffic officer\",\"relationship\":\"enemy\",\"sources\":{\"name\":[\"S1\"],\"role\":[\"S1\"]}}"}

data: {"type":"TOOL_CALL_END","toolCallId":"call_1"}
```

Fields: `name` (required), `isPlayer`, `role`, `relationship`, `location`, `disposition`,
`species`, `appearance` (physical look only), `voice` (how they speak and move),
`bio`, `quote`, `portrait` (the GM wants a portrait), `stats`, and for a player character `playerName`, `class`, `race`, `background`. `stats` is offered only when the
campaign's system has a sheet, with the sheet's sections and fields as its schema; the
server keeps only the values the sheet accepts, and drops `stats` when there is no sheet.
When a draft is asked over several turns, the search also runs on the GM's previous
message. When the tool is offered, the model also gets the campaign's characters (name and
role, up to 200, never notes), so a new one does not repeat them. `sources` maps each filled field to the `S` labels it came from; the server
resolves them like labels in text, so they arrive as `dm.citation` events, and a label it
never showed is dropped. A filled field with no resolved source is the model's idea and the
card marks it so. Up to ten drafts per reply, one call and one card each. The browser checks the arguments and shows the
draft as a card under the reply: every field with its value and its source (file, page,
heading) or an Idea mark, the stats, and Create, Edit on page and Discard. Edit on page
opens the NPC page (or the party page for a player character) with the draft unsaved, and
refuses while a record page with unsaved edits is open. Create, on the card or the page,
is the ordinary `POST /campaigns/{cid}/characters`; there is no assistant write
path. The stored message's `toolLabel` gains ` · Drafted <name>`. Once the GM creates the
character, the reply shows a card with the saved name, role, portrait and the start of the
bio, read from `GET /campaigns/{cid}/characters/{id}`. Without a portrait the card offers
generated portraits (open at once when the draft had `portrait: true`) through the
`…/portrait/prompt`, `…/portrait/generate` and `…/portrait` calls above; the link between reply and character
lives in the browser for the session only.

**Connections use two UI tools** ([ADR-0048](adr/adr-0048-record-connections.md)).
`open_connection_draft` takes `connections`, a list of up to ten, each with `fromType`,
`fromName`, `toType`, `toName` and `kind` (required), `label`, and `sources` for `kind` and
`label` (`S` labels, or `GM` for what the GM said); each shows a card whose Create is
`POST …/relationships`. `edit_connection` takes the
same pair with the new `kind` or `label`, opens the first record's page with the change filled
in (on the mind map, when that is open, the panel there), and the GM saves it. The browser matches names exactly, ignoring case; no match, two
matches, or a drafted pair that is connected already opens nothing and the chat says why; the
other pairs still open. A change to a pair that is not connected yet opens a draft card instead.

**A whole adventure uses one** ([ADR-0055](adr/adr-0055-adventure-draft-in-one-call.md)).
`open_adventure_draft` takes `about` (what the GM said it is about) and `language`, which the browser
ignores, then `title`, `premise`, `background`, `timeline`, `levelRange`, `place`,
`hooks`, `scenes`, `endings`, `characters` and `factions` (each a `name` and a `role`), with `sources`
for the texts and a list of `S` labels on each hook and scene. A hook names the
`playerCharacter` it starts from, or an empty string. It shows a card whose Create is
`POST …/adventures`; an unknown field, no title or no scene opens nothing. The browser links exact
names and lists the others as not in the campaign yet.

**The check of an adventure uses three.** `review_document` takes a `filename`, which may also be the
title of a written adventure, and optional pages; `show_finding` a `kind` and a `number`
([ADR-0053](adr/adr-0053-adventure-review.md)). `pick_fixes` takes `holes` and `newHooks`, the numbers
of everything ticked afterwards, and `then`: `wait`, or `make` to also make the adventure or work the
fixes in
([ADR-0057](adr/adr-0057-upgrading-a-checked-adventure.md)). A number the check does not have, or a
hole without an idea, ticks nothing.

**The mind map uses one** ([ADR-0050](adr/adr-0050-mind-map-page.md)). `open_mind_map` takes a
`name`, empty for the whole map, with its `type`, and `show`, a list of the kinds to leave on. It opens the page
around that record, saves nothing, and refuses an unknown name, a name two records share, and a
page with unsaved changes.

**A note is a card until the GM saves it** ([ADR-0060](adr/adr-0060-saving-a-note-from-the-chat.md)).
When the GM asks Quillbert to remember something or accepts an idea, the model calls
`open_note_draft`; the server streams the call and writes nothing:

```
data: {"type":"TOOL_CALL_START","toolCallId":"t2","toolCallName":"open_note_draft"}

data: {"type":"TOOL_CALL_ARGS","toolCallId":"t2","delta":"{\"language\":\"English\",\"title\":\"Old Tam kept the signet\",\"text\":\"Old Tam (Abbot Corvin) kept the Abbot's signet ring…\"}"}

data: {"type":"TOOL_CALL_END","toolCallId":"t2"}
```

The panel shows `title` (up to 120 characters) and `text` (up to 20,000) as an editable card,
the same one **Save to notes** opens under a reply. Saving it is `POST /campaigns/{cid}/notes`.
A `200` instead of a `202` means the campaign already held that note, so the card offers no Undo.
Undo is `DELETE` on the document. Discarding the card sends nothing.

`edit_note` changes a saved note ([ADR-0061](adr/adr-0061-notes-are-read-and-edited.md)): `language`, the
`note`'s title (left out for the open one), and any of `newTitle`, `replace` (`[{"old", "new"}]`,
words as they stand in the note) and `addText`, a paragraph for its end. The browser opens the note
with the changes filled in and marked; the GM's **Save changes** is the `PUT`. It changes nothing when
the page has unsaved writing, when no note or two notes have that title, or when the words are not there.

**Citations are a custom event.** AG-UI has no citation type — grounding is a product
concern, not a protocol one — so they are emitted as a namespaced `dm.citation` custom
event. That keeps the product-specific part visibly distinct from the protocol.

Tool-call events drive the design's green check chips. Citation events populate source
references (AC-002). When retrieval finds nothing relevant, the assistant says so
explicitly rather than answering unsourced (AC-003).

Citations follow `TextMessageEnd`: they are parsed from the finished text. The panel marks
each paragraph that holds none of the cited labels as an idea (ADR-0026). The retrieval
step is reported as the `search_documents` tool call above even though the server runs
it, not the model; the tools the model calls itself are the UI tools above. There is no `dm.proposal` yet.

A stream always opens with `RUN_STARTED` and closes with exactly one of `RUN_FINISHED` or
`RUN_ERROR`. A stream ending without either is a bug: the client cannot tell it from a
dropped connection.

## MCP servers ([ADR-0031](adr/adr-0031-gm-connected-sources.md))

A GM's read-only knowledge sources. Owned by the caller, not a campaign: another GM's
connection answers `404`.

| Method | Path | Purpose |
|--------|------|---------|
| `GET` | `/mcp-servers` | List the caller's connections, oldest first |
| `POST` | `/mcp-servers` | Add one |
| `PATCH` | `/mcp-servers/{id}` | Change name, url, token, description or ticked tools |
| `DELETE` | `/mcp-servers/{id}` | Remove it and its switches |
| `POST` | `/mcp-servers/{id}/test` | List the server's tools (rate-limited) |
| `PUT` | `/mcp-servers/{id}/campaigns/{cid}` | Switch on for a campaign |
| `DELETE` | `/mcp-servers/{id}/campaigns/{cid}` | Switch off for a campaign |
| `GET` | `/mcp-catalog` | The vetted apps a GM can add (#195) |

```jsonc
// POST /mcp-servers
{ "name": "Open5e", "url": "https://api.open5e.com/mcp", "token": "…", "consent": true,
  "catalogId": null,    // or a catalog entry's id, e.g. "obsidian"
  "description": "5e rules, spells and monsters" }   // optional, at most 200

// → 201, and every connection in GET /mcp-servers:
{ "id": 1, "name": "Open5e", "url": "https://api.open5e.com/mcp", "hasToken": true,
  "tools": ["search_rules"], "campaignIds": ["k3x9…"],
  "consentedAt": "2026-11-29T12:00:00Z", "catalogId": null,
  "description": "5e rules, spells and monsters" }
// GET /mcp-catalog → 200
[ { "id": "obsidian", "name": "Obsidian", "category": "notes", "connect": "server",
    "url": null, "allowedTools": ["obsidian_search_notes", "…"],
    "description": "Your vault, through an MCP server you host. …", "setupHelp": "…" } ]
// POST /mcp-servers/{id}/test → 200
[ { "name": "search_rules", "description": "Search rules.", "readOnly": true,
    "queryArg": "query" } ]
```

- **Add.** `consent` must be `true` (the GM agrees that questions leave Quillbert); the
  time is stored as `consentedAt`. Without it, `400`. `url` must be plain `https` with no
  credentials (`400`); the host is not resolved until it is called. There is no cap on how
  many (ADR-0035). `token` is optional.
- **Token.** Encrypted at rest with `CONNECTION_TOKEN_KEY`; never returned, only
  `hasToken`. `PATCH` with `"token": null` removes it. A new `url` without a `token`
  drops the saved one, so a secret never follows the address to another host. With no key
  configured, sending a token is `400`.
- **Tools.** `tools` are the names the GM ticked; `PATCH` replaces the list (at most 50).
  The server's `readOnly` is its own claim: Settings disables ticking `false` or `null`
  ones, and #160 refuses to call them.
- **Description.** What the source holds, in the GM's words: whitespace collapsed, at
  most 200 characters (`422`), `null` clears it. With the catalog's own description it
  is all the assistant reads when it picks which sources to ask (ADR-0035 decision 3).
- **Switches.** Off for every campaign until switched on; both calls are idempotent and
  answer `204`. The campaign must be the caller's too (`404`).
- **Test.** Five per minute per GM, then `429` with `Retry-After`. Any address the guard
  refuses gives one message, `422 {"detail": "this address cannot be used"}`, so the API
  cannot map a network; a server that is unreachable, slow, too large or malformed is
  `502` with the reason. `description` is for the GM and never reaches the model.
- **Catalog.** A constant in the code (ADR-0031 decision 2), signed-in only. `connect` is
  `signin` (Notion, Miro: OAuth, #197) or `server` (the GM's address: Obsidian, Custom).
  Only apps with their own MCP server are listed. `description` is ours, never a
  server's tool text (ADR-0031 CON-002). Adding with a `catalogId` that is `signin`, or
  unknown, is `400`. On a connection with a `catalogId`, ticking a tool
  outside its `allowedTools` is `422`; `null` means any tool the server marks read-only.

## Settings

| Method | Path | Purpose |
|--------|------|---------|
| `GET` | `/settings` | The caller's profile; the first read creates it, named from the email's local part |
| `PATCH` | `/settings` | Update profile fields; an omitted field is kept, an unknown one is `422` |
| `POST` | `/settings/avatar` | Multipart `file`: PNG, JPEG or WebP, 2 MB or less |
| `GET` | `/settings/avatar` | The stored avatar, `image/webp` |
| `DELETE` | `/settings/avatar` | Remove the avatar |

Always the token's user: no path names a user, so one GM can never read or change another's
profile.

```jsonc
// GET /settings, and the response of every write below
{ "displayName": "mira.vell", "tableName": null, "styleGuide": null,
  "email": "mira.vell@example.com",
  "avatarUrl": "/api/v1/settings/avatar?v=3f2a9c1e" }   // null when there is none

// PATCH /settings
{ "displayName": "Mira", "tableName": "The Ashfall Table",
  "styleGuide": "Short, concrete sentences." }
```

- `displayName` is trimmed and must be 1 to 60 characters; `tableName` is trimmed, at most
  80, and `null` or `""` clears it. Out of range is `400` with the reason.
- `styleGuide` (ADR-0026) is at most 4,000 characters (`422` above), trimmed, and `null`
  or `""` clears it. It is sent after the prompt in every campaign the GM owns.
- An avatar over 2 MB is `413`. One whose bytes are not PNG, JPEG or WebP, whatever its
  name or declared type, or that does not decode, is `415`. A stored avatar is always
  re-encoded to a 256×256 WebP, which drops EXIF and other metadata.
- `avatarUrl` changes with every upload, so the image is served `immutable`. An `<img>`
  cannot send the bearer token: the app fetches it and shows a blob, as for banners.
- `email` comes from the token (Supabase Auth); it is shown, not stored.

There is no provider or model setting: the active model is set by admin/env configuration,
and the Gateway only ever routes to a zero-retention (non-training) provider on the
allowlist ([ADR-0019](adr/adr-0019-openrouter-privacy-routing.md), AC-004).
