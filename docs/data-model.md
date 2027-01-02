# Data Model

Derived from the entity shapes in the design prototype. Storage is a single PostgreSQL
database — hosted in v1, with local self-hosting as a v2 goal, the same store in both
([ADR-0018](adr/adr-0018-hosted-first-local-v2.md)).

## Entity overview

```mermaid
erDiagram
    USER ||--o{ CAMPAIGN : owns
    USER ||--o{ MCP_SERVER : connects
    MCP_SERVER }o--o{ CAMPAIGN : "switched on for"
    USER ||--o{ OAUTH_ACCOUNT : "linked to"
    SYSTEM ||--o{ CAMPAIGN : "is played in"

    CAMPAIGN ||--o{ DOCUMENT : contains
    CAMPAIGN ||--o{ CHARACTER : contains
    CAMPAIGN ||--o{ FACTION : contains
    CAMPAIGN ||--o{ MAP : contains
    MAP       ||--o{ MAP_MARKER : holds
    CAMPAIGN ||--o{ QUEST : contains
    CAMPAIGN ||--o{ ENCOUNTER : contains
    CAMPAIGN ||--o{ SESSION : contains
    CAMPAIGN ||--o{ CONVERSATION : contains
    CAMPAIGN ||--o{ REGION : contains
    CAMPAIGN ||--o{ ADVENTURE : contains

    REGION ||--o{ REGION : "contains"
    REGION ||--o{ CHARACTER : "is where"

    CAMPAIGN ||--o{ FRONT : "has moving"
    CAMPAIGN ||--o{ CLUE : "holds"
    FRONT ||--o{ FRONT_STEP : "counts down"
    ADVENTURE ||--o{ CLUE : "may scope"
    SCENE }o--o{ CLUE : "can surface"

    ADVENTURE ||--o{ HOOK : "offers"
    ADVENTURE ||--o{ SCENE : "made of"
    ADVENTURE ||--o{ QUEST : "spawns"
    SCENE }o--|| REGION : "takes place in"

    DOCUMENT ||--o{ CHUNK : "extracted into"
    CHUNK ||--|| CHUNK_FTS : "indexed by"

    CHARACTER ||--o{ RELATIONSHIP : "source of"
    FACTION   ||--o{ RELATIONSHIP : "source of"
    QUEST     ||--o{ RELATIONSHIP : "source of"
    REGION    ||--o{ RELATIONSHIP : "source of"

    QUEST ||--o{ QUEST : "parent of"
    CONVERSATION ||--o{ MESSAGE : contains
    MESSAGE ||--o{ CITATION : cites
    CITATION }o--|| CHUNK : references
```

## Core entities

### Campaign

The top-level isolation boundary. Everything else belongs to exactly one campaign.

| Field | Type | Notes |
|-------|------|-------|
| `id` | text PK | Random hex, not a slug of the name. Rows created earlier keep their slug ids (e.g. `ashfall`); no migration rewrites them |
| `owner_id` | text? | The Supabase Auth user id (JWT `sub`) that owns it (DEC-005). Null only on rows created before ownership; nobody sees those |
| `name` | text | "Ashfall Reach" |
| `system_id` | text FK | **Required.** → `system.id`; exactly one per campaign (DEC-013) |
| `image_path` | text? | FileStore key of the uploaded banner; null falls back to a tint gradient |
| `tint` | text | `#RRGGBB` accent for the badge and the placeholder banner |
| `session_count` | int | Not stored: counted from the campaign's sessions |
| `last_played_at` | date? | Not stored: the newest session's `played_on`. The picker lists the last played campaign first |
| `created_at` | timestamp | |

### System

The game system a campaign is played in. Reference data: the rows ship with the schema
migration, and the campaign picker offers them.

| Field | Type | Notes |
|-------|------|-------|
| `id` | text PK | slug: `dnd-2014`, `dnd-2024`, `traveller-2e` |
| `name` | text UNIQUE | "D&D 2014", "D&D 2024", "Traveller 2e" |

Many-to-one: each campaign has exactly one system, and a system is shared by any number of
campaigns. A system that a campaign uses cannot be deleted.

GM-library documents list the systems they apply to (`document.systems`), so a 5e house
rule reaches only that GM's 5e campaigns
([ADR-0027](adr/adr-0027-layered-knowledge-admin-vault.md)). Open rules such as the SRDs
belong to the shared vault, wizard-vault
([ADR-0029](adr/adr-0029-wizard-vault-service.md)).

### Character

**One entity for NPCs and player characters**, distinguished by `is_player`. The design
renders them through different views but shares stats, connections, and portrait handling.

| Field | Type | Notes |
|-------|------|-------|
| `id` | int PK | |
| `campaign_id` | text FK | |
| `name` | text | |
| `role` | text | "Human Cleric", "Merchant Prince" |
| `level` | int? | |
| `is_player` | bool | splits NPC list from Party list |
| `relationship` | enum | `ally` \| `enemy` \| `family` \| `professional` \| `neutral` — drives colour everywhere |
| `location` | text? | "The Party", "Market Row" |
| `disposition` | text? | "Steadfast", "Active" |
| `species` | text? | "Aslan", "Human"; a player's profile `race` stands in when empty (#234) |
| `appearance` | text? | Physical look only (body, face, clothes, gear); portraits start from it (#234) |
| `voice` | text? | How they speak and move: pace, words, tics, gestures; up to 600 characters. The NPC follows it in a talk ([ADR-0051](adr/adr-0051-npc-talks.md); migration 0030) |
| `last_seen` | text? | "Session 13" |
| `stats` | json | `{characteristics:{STR:7,…}, skills:{skills:[…]}}` — keyed by the system's sheet, validated against it when one exists (DEC-002). Combat values (AC, HP, Speed) live here too, since systems differ: Traveller has none of them |
| `quote` | text? | |
| `notes` | text? | GM-private notes |
| `bio` | text? | The character's story, in every system; not GM-private |
| `portrait_path` | text? | |
| `portrait_generated` | bool | The portrait is an accepted AI draft (ADR-0036); shown as "Generated image" in the portrait viewer. False for uploads |
| `tags` | json | `["Healer","Faith"]` |

**Player-character extension** (present when `is_player`), stored as a `player_profile`
JSON column rather than a separate table — it is always fetched with the character and
never queried independently:

`player_name`, `class`, `race`, `background`, `xp`, `pronouns`, `bonds`

### Sheet template

One character sheet per system: the shape of `character.stats`
([ADR-0030](adr/adr-0030-sheet-schemas.md)). Drafted by the assistant from the vault's
rules, saved by the admin.

| Field | Type | Notes |
|-------|------|-------|
| `system_id` | text PK FK | `system.id` |
| `sheet` | jsonb | `{sections:[{key,label,fields:[{key,label,type,min?,max?,item_fields?}]}], sources:[{document_id,heading_path}]}` |
| `saved_by` | text | the admin's user id |
| `saved_at` | timestamptz | |

### Faction

| Field | Type | Notes |
|-------|------|-------|
| `id` | int PK | |
| `campaign_id` | text FK | |
| `name` | text | "The Pale Court" |
| `type` | text? | "Hidden cabal", "Merchant guild" |
| `relationship` | enum | same five values as Character |
| `influence` | text? | "High", "Unknown" |
| `reach` | text? | "Old Quarter", "Everywhere" |
| `motto` | text? | |
| `goal` | text? | |
| `notes` | text? | GM-private |

Faction membership is a join table `faction_member(faction_id, character_id)`. The
prototype stores members as names; real storage uses references so renames propagate.

### Relationship

Built (#151, [ADR-0048](adr/adr-0048-record-connections.md)). Polymorphic edges behind the
"Connections" lists on record pages and the mind map (#304). Any two characters,
factions, quests or places of one campaign can be connected.

| Field | Type | Notes |
|-------|------|-------|
| `id` | int PK | |
| `campaign_id` | text FK | |
| `source_type` | enum | `character` \| `faction` \| `quest` \| `region` |
| `source_id` | int | |
| `target_type` | enum | same four values |
| `target_id` | int | |
| `kind` | enum | `ally` \| `enemy` \| `family` \| `professional` \| `neutral` |
| `label` | text? | The GM's few words, up to 120 characters: "owes her 200 gold" |

Edges are **undirected**: one row per pair, with the two ends kept in a fixed order and the
pair unique, resolved in both directions on read. A record is never connected to itself.
Deleting a record deletes its rows, in the use case; there is no foreign key to do it.
A quest's giver, place and parent and a region's parent are fields, never rows here.

`graph_spot` holds where the GM put a record's card on the mind map
([ADR-0050](adr/adr-0050-mind-map-page.md)): `campaign_id`, `record_type` (same four values)
and `record_id` together as the key, then `x` and `y`, floats in the map's own units. No row
means the map places the card itself. Deleting a record deletes its spot, in the use case.

### Quest

Built (#249). The prototype's `color`, `glyph` and `is_person_quest` are not stored:
the tile is drawn from the status and the title, and the person mark from the giver
(DEC-017).

| Field | Type | Notes |
|-------|------|-------|
| `id` | int PK | |
| `campaign_id` | text FK | |
| `parent_quest_id` | int? FK | self-reference for subquests; rendered as "Subquest of …" |
| `title` | text | the only required field |
| `status` | enum | `available` \| `inprogress` \| `completed` \| `failed` \| `inactive` |
| `summary` | text? | one line for the list |
| `description` | text? | what the party knows |
| `reward` | text? | |
| `notes` | text? | GM-private (DEC-004) |
| `steps_done` | int | `cur`; 0 to `steps_total` |
| `steps_total` | int | `max`, 0 to 99; `0` means untracked |
| `giver_character_id` | int? FK | who gave it; cleared when that character is deleted |
| `region_id` | int? FK | where it happens (#250); cleared when that region is deleted |
| `adventure_id` | int? FK | the adventure it is part of (#219); cleared when that adventure is deleted |

### Encounter

Built (#259, [ADR-0038](adr/adr-0038-combat-forecasting-prep-tool.md)). Crucible's
saved fight. No forecast table: the forecast is recomputed from `base_seed` (DEC-018).

| Field | Type | Notes |
|-------|------|-------|
| `id` | int PK | |
| `campaign_id` | text FK | cascade on campaign delete |
| `name` | text | required, up to 200 letters |
| `posture` | enum | `steady` \| `conserve` \| `blaze`, the party's |
| `base_seed` | bigint | fight *i* uses `fight_seed(base_seed, i)`; kept on every change |
| `engine_version` | text | the engine the encounter last ran on |
| `combatants` | jsonb | both sides as a snapshot: `key, name, side, count, ac, hp, attacks[{name,to_hit,damage}], multiattack, multiattack_from, initiative, saves, spell_attack, spell_dc, spell_mod, level, spells, slots, cr, is_pc, features, source, character_id`. In a Traveller campaign `ac` and `hp` are null and `traveller` holds `strength, dexterity, endurance, intellect, protection, unarmed, weapons[{name,skill,melee,damage}]` ([ADR-0041](adr/adr-0041-combat-rules-packs.md)) |
| `updated_at` | timestamptz | orders the list |

Never indexed (BND-008).

### Region

Places. A region contains other regions, so "the Old Quarter" holds "Market Row" holds
"The Gilded Flagon" — one entity type at every scale rather than separate Region and
Location tables. Built in #250 (migration 0024); `image_path` is deferred.

| Field | Type | Notes |
|-------|------|-------|
| `id` | int PK | |
| `campaign_id` | text FK | |
| `parent_region_id` | int? FK | self-reference; null for top level |
| `name` | text | "The Old Quarter", "The Gilded Flagon" |
| `kind` | enum | `realm` \| `settlement` \| `district` \| `site` \| `building` \| `wilderness`; default `site` |
| `is_notable` | bool | **Surfaces it on the parent's page** — see below |
| `summary` | text? | One line, for lists and hover cards |
| `description` | text? | What the party sees on arriving |
| `read_aloud` | text? | Boxed text to read at the table |
| `notes` | text? | GM-private: secrets, what is really going on |
| `image_path` | text? | deferred |
| `tags` | json | `["Urban","Dangerous"]` |

**`is_notable` is a separate axis from hierarchy, deliberately.** The tavern where the party
always meets matters more than a street named once, regardless of how deep it nests. A
region's page shows the notable places anywhere under it as a short strip a GM can reach
in one click mid-session, each deeper one labelled with the place it sits in (Piotr,
2026-12-21); everything else stays in the tree. Without this, "easy to find" degrades into
"navigable if you remember where you put it".

A region cannot sit inside itself or anything under it. Deleting a region moves the places
inside it up to its parent, as subquests move up (DEC-017), and clears `quest.region_id`.

Planned: regions link to characters (`character.region_id`, replacing the free-text
`location`). A region already takes part in `relationship` edges, so a faction can be connected
to the district it controls.

### Map and Map marker

The campaign atlas ([ADR-0032](adr/adr-0032-gm-reference-atlas.md)): a GM-only reference
map with pins. A campaign has any number of maps.

| Field | Type | Notes |
|-------|------|-------|
| `id` | int PK | |
| `campaign_id` | text FK | |
| `name` | text | |
| `image_path` | text? | FileStore key of the image, stored as uploaded (ADR-0033) |
| `source_document_id` | int? FK | The generated document holding marker text (ADR-0034); cleared if that document is deleted |

`map_marker` is a pin:

| Field | Type | Notes |
|-------|------|-------|
| `id` | int PK | |
| `campaign_id` | text FK | Carried so the scoping filter needs no join (DEC-005) |
| `map_id` | int FK | Deleting the map deletes its markers |
| `x`, `y` | float | Fractions of the image's width and height, 0 to 1 (DEC-016) |
| `title` | text | |
| `description` | text? | Indexed as a campaign source (ADR-0034) |
| `notes` | text? | GM-private, never indexed (DEC-004) |
| `icon` | text? | A key the client maps to a drawing (`town`, `castle`, `cave`, …); an unknown key shows the plain pin |
| `color` | text? | `#rrggbb` |
| `tags` | text[] | Free labels the GM types, as on a character (at most 20, 40 characters each). Indexed with the description (ADR-0034). The viewer filters by them; there is no tag table, the tags in use are read off the markers |
| `target_type` | enum? | `character` \| `faction` \| `map` \| `region` |
| `target_id` | int? | Set together with `target_type` |

A marker links to at most one record, in the polymorphic shape of `relationship`. A link
to a map is how maps nest. There is no foreign key, so deleting the target clears the link
in application code and the pin stays. A marker linked to a region keeps its own
description; the region's summary is shown beside it, read live and never copied, so it is
not in the map's generated source.

### Adventure

Built (#219, [ADR-0054](adr/adr-0054-written-adventures.md)), with its hooks, scenes and who
is in it. A story unit above quests: premise, the reasons a party gets involved, and the
scenes it is made of. It is saved whole. Modelled on how published modules are actually
structured — background, hooks, acts, NPCs, rewards.

| Field | Type | Notes |
|-------|------|-------|
| `id` | int PK | |
| `campaign_id` | text FK | |
| `title` | text | "The Broker's Old Bargain"; the only required field |
| `status` | enum | `draft` \| `ready` \| `running` \| `completed` \| `abandoned` |
| `premise` | text? | One paragraph: what this is about |
| `background` | text? | What is really happening, which players discover through play. For the GM, but Quillbert reads it |
| `timeline` | text? | What happens if nobody steps in. For the GM, but Quillbert reads it |
| `endings` | json | The ways it can end, in order; at most 20 |
| `level_range` | text? | "3–5"; free-form, systems differ |
| `region_id` | int? FK | Where it takes place; cleared when that region is deleted |
| `notes` | text? | GM-private (DEC-004) |
| `source_document_id` | int? FK | Its generated document ([ADR-0034](adr/adr-0034-marker-text-as-source.md)) |

A shape for the whole adventure (dungeon crawl, node-based, branching) was planned as
`structure`, and is not built: nothing on the page would read it.

**`hook`** — a dramatic challenge the party is motivated to take on. Hooks are the
adventure's *objectives*, not merely its opening.

| Field | Type | Notes |
|-------|------|-------|
| `id` | int PK | |
| `adventure_id` | int FK | |
| `ordinal` | int | Order; at most 20 hooks |
| `text` | text | "Recover the Envoy's cipher before the Court does" |
| `kind` | enum | `combat` \| `exploration` \| `investigation` \| `social` |
| `is_proactive` | bool | Proactive hooks come looking for the PCs; reactive ones must be found |
| `motivation` | text? | "Duty", "Greed" — which characters it catches |

**`kind`** matters for balance. Four combat hooks and nothing social produces a narrow
adventure, and the tag makes that visible without reading each one.

**`scene`** — the beats an adventure is made of. Ordered, but a GM runs them in whatever
order the table produces.

| Field | Type | Notes |
|-------|------|-------|
| `id` | int PK | |
| `adventure_id` | int FK | |
| `ordinal` | int | Suggested order; at most 60 scenes |
| `title` | text | "Smoke over Riverside" |
| `purpose` | text? | Free-form beat label — see templates below |
| `summary` | text? | What happens, in a line |
| `read_aloud` | text? | Boxed text |
| `gm_notes` | text? | GM-private (DEC-004): what can go wrong, what the NPCs want |
| `region_id` | int? FK | Where it happens; cleared when that region is deleted |
| `is_optional` | bool | Skippable if time runs short |

**`purpose` is free text, not an enum**, because the useful beat labels differ by template:

| Template | Beats |
|----------|-------|
| **Five-Room Dungeon** | Entrance · Obstacle · Setback · Climax · Reward |
| **Five-Node Mystery** | Hook · three POIs · Reveal |
| **The Quest** | Hook · Acquisition · Challenges · Complications · Closure |

Templates are *starting points a GM outlines from*, not a schema: the page lays out empty scenes
and stores nothing about which one was picked. Constraining `purpose` to
one template's vocabulary would have made the other two awkward to express.

Scenes are called scenes, not rooms, deliberately: the same structures drive urban intrigue
and investigation, not only dungeons.

**Joins**

| Table | Purpose |
|-------|---------|
| `adventure_character` | Which characters appear, with a `role` note ("the client", "the twist"); at most 60 |
| `adventure_faction` | Which factions are involved and how |
| `scene_character` | Planned (#305): which NPCs are present in a given scene |
| `scene_clue` | Planned: which clues *can* surface in a scene — many-to-many, deliberately |

A quest belongs to an adventure through its own `adventure_id`, or stands alone. Deleting an
adventure deletes its hooks, scenes and joins, and keeps its quests, characters, factions and
places.

### Front

**Adventures are born from the movement of fronts** — goal-oriented threats that advance
whether or not the PCs engage. A front belongs to the campaign, not to one adventure: it
is what makes a world feel like it is moving.

| Field | Type | Notes |
|-------|------|-------|
| `id` | int PK | |
| `campaign_id` | text FK | |
| `name` | text | "The Pale Court's search for the cipher" |
| `kind` | enum | `threat` \| `asset` — an allied faction works the same way, with assets instead of dangers |
| `goal` | text | What it is driving toward |
| `stakes` | text? | The open question: how will this land on the PCs or the world? |
| `status` | enum | `looming` \| `active` \| `resolved` \| `averted` |
| `notes` | text? | GM-private |

**`front_step`** — the timeline. A countdown clock: what happens next if nobody stops it.

| Field | Type | Notes |
|-------|------|-------|
| `id` | int PK | |
| `front_id` | int FK | |
| `ordinal` | int | Sequence |
| `text` | text | "The Watch captain is replaced" |
| `is_done` | bool | Ticked when it happens at the table |
| `trigger` | text? | What advances it, if not simply time |

Fronts link to characters and factions through `front_participant`, so "who is behind this"
is queryable and shows up on the mind map.

A simple threat needs only a goal and a three-step timeline — the model should not demand
more than that to be useful.

### Clue

**Clues are not owned by a scene.** They are discrete pieces of information that can surface
anywhere, and binding one to a single location is how a party gets stuck.

| Field | Type | Notes |
|-------|------|-------|
| `id` | int PK | |
| `campaign_id` | text FK | |
| `adventure_id` | int? FK | Null for campaign-wide secrets |
| `text` | text | "The cipher was moved before the fire" |
| `reveals` | text? | The secret it points to — used to group clues |
| `is_essential` | bool | Marks a narrative chokepoint |
| `is_revealed` | bool | Ticked when the party learns it |

**The three-clue rule.** Any secret the adventure depends on needs **at least three** clues
pointing at it, because players miss things. `is_essential` plus grouping by `reveals` makes
that checkable: the UI can warn when an essential secret has fewer than three routes to it.

This is why `scene_clue` is many-to-many. A clue that can only appear in one place is the
failure the rule exists to prevent.

### Document and Chunk

The ingestion pipeline's output. See [architecture.md](architecture.md).

**`document`**

| Field | Type | Notes |
|-------|------|-------|
| `id` | int PK | |
| `campaign_id` | text? FK | set for a campaign document; null for a GM-library one |
| `owner_id` | text? | the GM, for a GM-library document; null for a campaign one. Exactly one of the two is set (DEC-014) |
| `systems` | text[] | the systems a GM-library document applies to; empty = all. Unused for a campaign document |
| `knowledge` | enum | `reference` (searched, cited) \| `craft` (loaded by task, never cited) — ADR-0027 |
| `preferred` | bool | a GM's craft entry that comes first and wins a conflict with the vault's |
| `filename` | text | "Core Rulebook v3.pdf" |
| `kind` | enum | `PDF` \| `DOC` \| `IMG` |
| `page_count` | int? | |
| `meta` | text? | "stat blocks · rules" |
| `status` | enum | `queued` \| `processing` \| `indexed` \| `failed` \| `awaiting_ocr` |
| `language` | text | tsvector config for this document's chunks. `simple` stems nothing; an English rulebook uses `english` (ADR-0021 IMP-011) |
| `progress` | int | 0–100, drives the progress bar |
| `error` | text? | populated on `failed` |
| `storage_key` | text | opaque key into the `FileStore` — a path locally, an object key when hosted |
| `source` | enum | `upload` \| `google_drive` \| `note` — where it was imported from (ADR-0017), or a note written in the app (ADR-0061) |
| `source_ref` | text? | the Drive file id when `source = google_drive` |
| `title` | text? | a note's title as the GM wrote it; null for every other document |
| `sha256` | text | content hash; the same file uploaded twice is not extracted or embedded twice (ADR-0021 IMP-003). Unique per campaign, and per system for library documents |
| `uploaded_at` | timestamp | |

**`chunk`**

| Field | Type | Notes |
|-------|------|-------|
| `id` | int PK | |
| `document_id` | int FK | |
| `campaign_id` | text? FK | copied from the document; a document does not move campaigns |
| `owner_id`, `systems` | | copied from the document, so retrieval filters chunks alone |
| `ordinal` | int | position within document. Unique with `document_id` |
| `page_from`, `page_to` | int? | for citations |
| `heading` | text? | nearest section heading |
| `content` | text | the indexed text |
| `tsv` | tsvector | set at insert with `to_tsvector(document.language, content)`, not a generated `english` column |
| `embedding` | vector(1024) | embedded at ingestion by the one fixed model (ADR-0021) |
| `embedding_model` | text? FK → `embedding_space.model` | the model that produced `embedding`; null exactly when `embedding` is null |

Retrieval is **hybrid**: `tsv` and `embedding` are queried in the same row and the same
transaction, then fused with reciprocal rank fusion
([ADR-0021](adr/adr-0021-gemini-embeddings-via-openrouter.md)). Results below a relevance floor are treated
as no result, so the assistant still says the material does not cover it rather than answering from weak matches
(AC-003). Built as the `ChunkSearch` port (`ports/search.py`), one SQL statement in
`SqlChunkSearch`: the keyword leg admits only chunks matching the query, the vector leg
only those at or above `retrieval_floor` cosine similarity, and both are scoped to the
campaign's `indexed` documents (BND-003). With no query vector it runs keyword-only.

**Saved notes are documents.** A note the GM saves is a `DOC` with `source = note` and its
`title`, stored as `note-<title>.md` and put through the same deterministic pipeline
([ADR-0060](adr/adr-0060-saving-a-note-from-the-chat.md)). No note table exists: retrieval cites
notes like any chunk. An edit stores a new document, lets older replies keep the passage they
cited, and removes the old one ([ADR-0061](adr/adr-0061-notes-are-read-and-edited.md)). The text is
the GM's — they saved it — so BND-001 holds.

Retrieval for a campaign searches two layers in the same query: the campaign's chunks and
its owner's GM library, the latter filtered to the campaign's system
([ADR-0027](adr/adr-0027-layered-knowledge-admin-vault.md)). The shared vault,
wizard-vault, is queried separately over MCP and merged by rank
([ADR-0029](adr/adr-0029-wizard-vault-service.md)). Only `reference` chunks are
searched; `craft` is loaded by task. No other shared scope exists.

**`embedding_space`** — one row, the model that produced every stored embedding.

| Field | Type | Notes |
|-------|------|-------|
| `model` | text PK | `google/gemini-embedding-2` |
| `dimensions` | int | `1024`; must match the `chunk.embedding` column |
| `created_at` | timestamp | |

The backend refuses to embed with a model other than the one recorded here, so vectors
from two models can never mix. Changing model is a re-embed migration (ADR-0021).
Each chunk also names its own model (`chunk.embedding_model`). During a model change,
the chunks whose `embedding_model` is not the new model are exactly the ones left to
re-embed, so the migration can run in batches and resume. The foreign key has no
`ON UPDATE CASCADE`: renaming a model here can never relabel vectors it did not produce.

**DEC-012 — chunk text, keyword index, and embedding are one row.**
Splitting them across stores would buy nothing here and cost cross-store consistency: a
chunk and its vector must not be able to disagree about which document they belong to. It
also keeps citations trivial — a fused hit is still a chunk with a page span.

### Session

| Field | Type | Notes |
|-------|------|-------|
| `id` | int PK | |
| `campaign_id` | text FK | |
| `title` | text | "The Vaults Below" |
| `played_on` | date | Renders as a day + month tile. Lists sort by it, newest first, then by `id` |
| `duration` | text? | "3h 40m"; free text, at most 40 characters, only shown |
| `tags` | text[] | `["Combat","Discovery"]`; same limits as a character's tags |
| `summary` | text? | The short version, plain text (DEC-019) |
| `log` | text? | What happened, plain text (DEC-019) |
| `source_document_id` | int? FK | The generated document holding the text; cleared if that document is deleted |

A session's title, date, tags, summary and log are a campaign source, by the method of
[ADR-0034](adr/adr-0034-marker-text-as-source.md): each save writes them to a Markdown
document (`session-2026-12-18-the-vaults-below.md`) that is ingested like an upload, and
the document it replaces is deleted, keeping old replies' citations as snapshots. A
session with neither log nor summary has no document; deleting a session deletes its
document. Only what the GM saved is there (BND-008).

### Conversation, Message, Citation

| Entity | Key fields |
|--------|-----------|
| `conversation` | `id`, `campaign_id`, `character_id?`, `mode` (legacy, not read), `started_at` |
| `message` | `id`, `conversation_id`, `role` (`user`\|`assistant`), `content`, `mode` (legacy, not read), `created_at`, `tool_label?`, plus the trace columns below on assistant messages |
| `citation` | `id`, `message_id`, `chunk_id?`, `label`, `quote?`, `filename?`, `attribution?` |

Citations satisfy AC-002 and make grounding auditable. They are also the provenance of a
reply: a paragraph is from the material exactly when it holds a stored citation's label,
and every other paragraph is shown as an idea
([ADR-0026](adr/adr-0026-one-assistant-claim-provenance.md); AC-015). `message.mode` is
no longer written for new messages; it stays readable for rows written before ADR-0026.

A passage from a GM's MCP connection has no chunk ([ADR-0031](adr/adr-0031-gm-connected-sources.md)):
its citation has a null `chunk_id` and keeps a snapshot instead, the passage in `quote`, the
connection's name in `filename` and `External · {name}` in `attribution`. The snapshot is
never chunked or indexed (AC-017). Migration 0016.

A map's or a session's generated document is replaced on every save that changes its text
([ADR-0034](adr/adr-0034-marker-text-as-source.md) IMP-007). Its citations become the same
kind of snapshot first, with `Earlier version` in `attribution`, so a reply keeps its
provenance.

A conversation with a `character_id` is a **talk** with that NPC
([ADR-0051](adr/adr-0051-npc-talks.md)): it runs on the `in_character` profile, its replies
carry no citations, and it is listed on the NPC's page, never in Quillbert's list. Deleting
the character deletes its talks (foreign key, cascade; migration 0030).

Conversations are **not** memory. They are never chunked or indexed (AC-017); only notes
the GM saves become sources.

Assistant-message columns. All are null on user messages. Usage is null when no provider
was called ([ADR-0024](adr/adr-0024-quillbert-prompt-profiles.md)).

| Field | Type | Notes |
|-------|------|-------|
| `prompt_id` | text? | `quillbert`, or `in_character` in a talk (`research` on rows written before ADR-0026) |
| `prompt_version` | text? | 12 hex chars of SHA-256 over the profile's system text, its tool schema and its format line ([assistant-prompts.md](assistant-prompts.md)) |
| `model` | text? | OpenRouter route actually called |
| `ttft_ms`, `duration_ms` | int? | time to first token, total |
| `prompt_tokens`, `completion_tokens` | int? | as reported by the provider |
| `cost_usd` | numeric(12,8)? | as reported by the provider |
| `finish_reason` | text? | why the provider stopped; `length` = the token ceiling cut the reply, which the panel flags |

Migration 0009 adds the trace columns (`prompt_id` … `cost_usd`); migration 0018 adds
`finish_reason`.

### MCP server

A read-only knowledge source a GM connected ([ADR-0031](adr/adr-0031-gm-connected-sources.md)).
Owned by the GM, not a campaign (DEC-015).

| Field | Type | Notes |
|-------|------|-------|
| `id` | int PK | |
| `owner_id` | text | The Supabase Auth user id, as on `campaign` |
| `name` | text | "Open5e" |
| `url` | text | Plain `https`; the address guard checks the host on every call |
| `sealed_token` | text? | Fernet ciphertext of the bearer token under `CONNECTION_TOKEN_KEY`; never returned |
| `tools` | text[] | Tool names the GM ticked |
| `catalog_id` | text? | The catalog entry it was added from (`obsidian`, …); its allowlist bounds `tools`. Migration 0021 |
| `description` | text? | What it holds, in the GM's words, at most 200 characters; the router reads it (ADR-0035). Migration 0021 |
| `consented_at` | timestamp | When the GM agreed that questions leave Quillbert |
| `created_at` | timestamp | |

`campaign_mcp_server(mcp_server_id, campaign_id)` is the per-campaign switch: a row is on,
no row is off. Both foreign keys cascade, so removing the connection or the campaign
turns it off. A GM may have any number (ADR-0035). Migration 0015.

### User

A real account. v1 authenticates with **Supabase Auth**
([ADR-0020](adr/adr-0020-supabase-auth.md)): credentials — password, email verification,
Google identity — live in Supabase's `auth` schema, not here. This record is the app-side
**profile**, keyed to the Supabase Auth user; entities that reference an owner
(`campaign.owner`, …) key off its `id`.

| Field | Type | Notes |
|-------|------|-------|
| `user_id` | text PK | The Supabase Auth user id |
| `display_name` | text | "Game Master"; on first read, the email's local part |
| `table_name` | text? | "The Ashfall Table" |
| `avatar_key` | text? | File store key of the avatar, re-encoded to a 256×256 WebP |
| `style_guide` | text? | "How I write adventures" — the GM's writing standards, placed after the system prompt in every campaign ([ADR-0026](adr/adr-0026-one-assistant-claim-provenance.md)). Planned (#192) |
| `created_at` | timestamp | |

No email, password or email-verification columns here: Supabase Auth owns them, and the
token carries the email. The table is `profile` (migration 0020); `style_guide` is at most
4,000 characters.

**Supporting tables**

| Table | Fields | Purpose |
|-------|--------|---------|
| `oauth_account` | `user_id`, `provider`, `provider_user_id` | Links a Google identity to a user |
| `password_reset` | `user_id`, `token_hash`, `expires_at`, `used_at` | Single-use reset tokens |
| `refresh_token` | `user_id`, `token_hash`, `expires_at`, `revoked_at` | Long-lived sessions |

**Tokens are stored hashed, never in the clear** — same reasoning as passwords. A database
read must not yield anything usable to log in with.

## Modelling decisions worth noting

**DEC-001 — Characters and players are one table.**
The design's `isPlayer` flag, shared stat block, and shared connection list make a single
table the honest model. Splitting them would duplicate every shared column and complicate
the graph, which does not care which kind a node is.

**DEC-002 — `stats` is JSON, not columns.**
D&D 2024 and Traveller 2e have different attributes. A fixed six-column stat block would
be wrong for one of the two systems the picker requires on day one. Its shape comes from
the system's sheet template, which validates every write when one is saved; without one,
`stats` is a free object ([ADR-0030](adr/adr-0030-sheet-schemas.md)).

**DEC-003 — Relationships are first-class rows, not embedded lists.**
The prototype embeds `connections` in each entity. Real storage needs edges queryable
from both ends to render a graph without loading every entity.

**DEC-005 — Campaigns carry `owner_id`; everything else scopes through campaign.**
`campaign.owner_id` is the Supabase Auth user id. There is no foreign key: that table
lives in Supabase's `auth` schema, and the app-side `user` profile does not exist yet. Characters, quests, and documents scope by
`campaign_id` and inherit ownership through it, so a single join answers "may this user see
this row?" Denormalising `owner_id` onto every table would create two sources of truth that
can disagree.

This makes `BND-003` load-bearing rather than tidy: with real users, a missed owner filter
is a data leak, not an inconvenience. Enforce it in the repository layer, and test it
(IMP-011 in [ADR-0008](adr/adr-0008-own-auth-v1.md)).

Built: the campaign repository filters every read on `owner_id`, and every route under
`/campaigns/{id}/…` first checks that the caller owns that campaign, answering `404` if not.
Migration 0007 adds the column as nullable because campaigns made before it have no
known owner. Such a campaign is visible to nobody until it is claimed by hand:
`UPDATE campaign SET owner_id = '<Supabase user id>' WHERE id = '…';`

**DEC-016 — A marker's position is a fraction of the image, not a pixel.**
A GM replaces a map with a sharper scan of the same drawing. Pixel coordinates would need
every marker rescaled; fractions of width and height need nothing. A crop or a new margin
still moves pins off their features under any scheme, so the client warns when the aspect
ratio changes (ADR-0033).

**DEC-006 — One Region entity at every scale, with notability as a separate flag.**
A realm, a district, and a tavern are the same kind of thing differing in scope, so one
self-referencing table beats parallel Region and Location tables that would need identical
columns and duplicate every relationship. `is_notable` then answers a different question
from `parent_region_id`: not *where does this sit* but *is this worth surfacing*. Depth in a
tree is a poor proxy for importance.

**DEC-007 — Scenes, not rooms; and both prep families are first-class.**
Adventure structures split into *procedural* (dungeon, hex, point, node crawls — emergent,
needing flexible tools) and *story-driven* (linear, branching, mystery — directed, needing
prepared plans). An earlier draft modelled only the second: ordered scenes with read-aloud
text is plan-shaped. `adventure.structure` restores the first, and scenes are named for
narrative beats rather than floor plans because the same shapes drive urban intrigue and
investigation.

**DEC-008 — `read_aloud` and `notes` are separate fields, everywhere they appear.**
Published modules distinguish boxed text (read to players) from GM-facing detail (what is
really happening). Merging them risks reading a secret aloud, which is unrecoverable at the
table. This extends DEC-004's private-notes convention rather than inventing a new one.

**DEC-009 — Clues are campaign-level and many-to-many with scenes.**
The three-clue rule exists because players miss things: any essential secret needs at least
three routes to it. A clue owned by one scene is exactly the single point of failure that
rule guards against, so `scene_clue` is a join and `is_essential` makes the check
mechanical.

**DEC-010 — Fronts belong to the campaign, not to an adventure.**
A front advances whether or not the PCs engage, and the same threat drives several
adventures. Modelling it under Adventure would end when the adventure did, which is the
opposite of what makes a world feel alive.

**DEC-011 — Scene `purpose` is free text, not an enum.**
Three common templates use three different beat vocabularies. An enum would have privileged
one and made the others awkward, and templates are prompts for a GM outlining, not a schema
to conform to.

**DEC-014 — A document's layer is its owner columns, not a table per layer.**
Campaign and GM-library documents share one pipeline, one chunk table and one search;
only `campaign_id` and `owner_id` tell them apart, under a check constraint. A table per
layer would double the ingestion and search code for no difference in shape
([ADR-0027](adr/adr-0027-layered-knowledge-admin-vault.md)).

**DEC-013 — The game system is a table, referenced by the campaign.**
Free text let "D&D 2024", "DnD 2024", and a typo become three systems silently, and the
add-campaign modal needs a fixed list to offer. A `system` row gives the picker its options
and lets the database refuse a campaign without one. The relationship is many-to-one, not
one-to-one: one system serves many campaigns. A Postgres enum was rejected because adding a
system would need a type migration rather than a row.

**DEC-004 — GM notes are private by construction.**
`notes` on characters, factions and quests hold spoilers ("Do not reveal before Session 15").
They are never included in assistant context unless the GM asks about them explicitly.

**DEC-017 — A quest's tile is derived, and its subquests outlive it.**
The prototype stored a colour, a glyph and a person flag per quest; nothing a GM types
should be needed to make a row look right, so the tile takes its colour from the status,
its letter from the title, and the person mark from `giver_character_id`. Deleting a
quest moves its subquests up to its own parent in the same transaction, so nothing a GM
wrote disappears with a parent; the self-FK's `SET NULL` is only a safety net. A quest
can never sit under its own subquest (`400`).

**DEC-018 — An encounter stores a snapshot and a seed, not a forecast.**
Combat values differ by system and are often missing from a sheet, so an encounter
keeps its own copy of each side, prefilled from `character.stats` where it can be and
filled by the GM where it cannot; saving it never writes to a character (BND-007). The
engine is deterministic, so `base_seed` plus `engine_version` reproduce every number
and every replay; storing the counts would only add a copy that can go stale.

**DEC-019 — A session's log and summary are plain text.**
The log is read back by search and by the model far more than it is styled, and the
Markdown source needs text, not markup. Plain text needs no sanitising, and a rich
editor can be added over it later without a migration. This replaces the planned
`body_html`.

**DEC-015 — An MCP connection belongs to the GM, switched on per campaign.**
A GM reads the same rules server in every campaign, so the connection, its URL and its
token are stored once, under `owner_id`, and a join row switches it on for a campaign.
Storing it per campaign would copy the token into every campaign that uses it. This is
the third read scope beside campaign and GM library: one GM's connection must never be
called for another GM's campaign, so a switch checks that the caller owns both
([ADR-0031](adr/adr-0031-gm-connected-sources.md) NEG-003).
