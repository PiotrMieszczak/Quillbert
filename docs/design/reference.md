# Design Tokens

Transcribed from the design prototype, palette and type per the practical theme (#235):
neutral charcoal, the gold accent kept, Inter for the interface and Source Serif 4 for titles. These values are **authoritative** — components
reference tokens, never literals. The code is `frontend/src/styles/tokens.css`.

Two themes: dark is the default (`:root`), light applies on `<html data-theme="light">`.
Where a token has no light value it is the same in both.

## Color

### Surfaces

| Token | Dark | Light | Used for |
|-------|------|-------|----------|
| `--surface-app` | `#14161B` | `#F6F4EF` | Page background, button ink on accent |
| `--surface-sunken` | `#101216` | `#F2EFE9` | Inputs, AI panel background |
| `--surface-raised` | `#1B1E25` | `#FFFFFF` | Cards, nav rail, composer, citation chips |
| `--surface-elevated` | `#232731` | `#F1ECE2` | Raised buttons, user chat bubble, action hover |
| `--surface-hover` | `#2A2F3A` | `#E4DFD5` | Hover states, stat tiles |
| `--surface-subtle` | `#1F232B` | `#FAF8F4` | Nav rail item hover |
| `--gradient-stop-b` | `#232731` | `#F1ECE2` | Placeholder stripes |

### Borders

| Token | Dark | Light | Used for |
|-------|------|-------|----------|
| `--border-subtle` | `#23272F` | `#E2DDD3` | Card and panel dividers |
| `--border-default` | `#2C313B` | `#DDD7CC` | Inputs, chips, composer |
| `--border-strong` | `#313643` | `#D5CDC1` | Nav rail, mobile sheets |
| `--border-emphasis` | `#3A404C` | `#C6BDAF` | Raised buttons, hover and focus borders |
| `--border-hover` | `#464D5B` | `#B2A899` | Scrollbar thumb hover |
| `--border-emphasis-hover` | `#5A6270` | `#7F766A` | Login Google button, hover |

### Text

| Token | Dark | Light | Used for |
|-------|------|-------|----------|
| `--text-primary` | `#ECEEF2` | `#1D1B18` | Headings, body |
| `--text-secondary` | `#B5BCC9` | `#4F4A42` | Supporting copy |
| `--text-muted` | `#8E96A6` | `#6E675C` | Labels, meta, placeholders (6.1:1 dark, 5.1:1 light on `--surface-app`) |
| `--text-faint` | `#5C6474` | `#958B7D` | Decorative and disabled only, never body copy |

### Accent and status

| Token | Dark | Light | Used for |
|-------|------|-------|----------|
| `--accent` | `#E8B87A` | `#94560F` | Primary actions, active nav, focus, streamed-word ink |
| `--accent-hover` | `#F5D4A6` | `#74400A` | Link hover, card sheen |
| `--accent-wash` | `rgba(232,184,122,.1)` | `rgba(148,86,15,.1)` | Active chip, spark tiles |
| `--success` | `#7FD4A0` | `#1D7444` | Indexed status, completed reading steps, "Copied" |
| `--success-wash` | `rgba(127,212,160,.06)` | `rgba(29,116,68,.06)` | Gateway callout background |
| `--success-border` | `rgba(127,212,160,.2)` | `rgba(29,116,68,.2)` | Gateway callout border |

There are no accent glows: buttons and FABs carry no coloured shadow.

### Relationship colors

Used consistently across NPC cards, faction cards, graph edges, and connection lists.

| Token | Dark | Light | Meaning |
|-------|------|-------|---------|
| `--rel-ally` | `#7FD4A0` | `#1D7444` | Ally |
| `--rel-enemy` | `#EF7777` | `#BE3838` | Enemy; also errors |
| `--rel-family` | `#E8B87A` | `#94560F` | Family |
| `--rel-professional` | `#7BA3D6` | `#2D61A4` | Professional |
| `--rel-neutral` | `#868B94` | `#6B645B` | Neutral |

A `showRelationshipColors` setting collapses all of these to `--rel-neutral`.

### Other

| Token | Dark | Light | Used for |
|-------|------|-------|----------|
| `--quest-subquest` | `#8B6FC4` | `#6A4FB0` | Subquest tiles |
| `--kind-realm` | `#E8B87A` | `#94560F` | Region tile, realm |
| `--kind-settlement` | `#7BA3D6` | `#2D61A4` | Region tile, settlement |
| `--kind-district` | `#A58AD8` | `#6A4FB0` | Region tile, district |
| `--kind-site` | `#7FD4A0` | `#1D7444` | Region tile, site |
| `--kind-building` | `#E0A07A` | `#A4532A` | Region tile, building |
| `--kind-wilderness` | `#6FAE7F` | `#3F7A4C` | Region tile, wilderness |
| `--outcome-clean` | = `--success` | = `--success` | Crucible: a clean win |
| `--outcome-drop` | = `--accent` | = `--accent` | Crucible: someone drops, all live; HP under half |
| `--outcome-death` | = `--rel-enemy` | = `--rel-enemy` | Crucible: a PC dies; a TPK is the same colour as an outlined ring |
| `--outcome-stalled` | = `--rel-neutral` | = `--rel-neutral` | Crucible: no winner in 20 rounds |
| `--side-party` / `--side-foes` | = `--rel-professional` / `--rel-enemy` | same | Crucible: fighter rings and HP bars |
| `--statblock-rule` | `#C2503F` | `#A8321F` | Stat block rules (D&D Beyond style) |
| `--statblock-label` | `#E6806F` | `#A8321F` | Stat block field labels |
| `--secret` | `#9B83E8` | `#5B3FB0` | GM-only notes: label and icon |
| `--secret-wash` | `rgba(155,131,232,.08)` | `rgba(91,63,176,.06)` | GM-only notes box fill |
| `--secret-border` | `rgba(155,131,232,.4)` | `rgba(91,63,176,.35)` | GM-only notes box border (full border, never one side) |
| `--preview-dark-bg` / `--preview-light-bg` | `#14161B` / `#F6F4EF` | — | Appearance theme swatches, fixed in every theme |
| `--preview-dark-line` / `--preview-light-line` / `--preview-system-line` | `#3A404C` / `#D5CDC1` / `#8E96A6` | — | Swatch bars |
| `--scrollbar-thumb` | `#3A404C` | `#C6BDAF` | Scrollbar (hover `--border-hover`) |
| `--scrim` | `20 22 27` | `250 248 243` | RGB triplet for translucent layers: `rgb(var(--scrim) / .72)` |
| `--backdrop` | `rgb(var(--scrim) / .6)` | — | Modal and sheet backdrop, no blur |
| `--surface-tabbar` | `rgb(var(--scrim) / .94)` | — | Mobile tab bar |

Nothing uses `backdrop-filter`: a translucent layer sits on a scrim, never a blur.

Google brand glyph colors (login only): `#4285F4`, `#34A853`, `#FBBC05`, `#EA4335`.

## Typography

Loaded from Google Fonts in `frontend/index.html`.

| Token | Stack |
|-------|-------|
| `--font-display` | `'Source Serif 4', Georgia, serif` |
| `--font-body` | `'Inter', system-ui, sans-serif` |
| `--font-mono` | `'JetBrains Mono', monospace` |

**Source Serif 4** — brand, page titles, entity names, stat values, Quillbert's name.
**Inter** — all UI text.
**JetBrains Mono** — eyebrow labels (uppercase, `letter-spacing: .06em`, ~12px), keycaps,
citation chips.

### Sizes observed

| Use | Size / weight |
|-----|---------------|
| Brand wordmark (login) | 27px / 600 Source Serif 4 |
| Page title | 30px Source Serif 4 |
| Section heading | 20px Source Serif 4 |
| Rail brand | 17px / 600 Source Serif 4 |
| Body | 13–14px Inter |
| Assistant reply | 14px / 1.65 |
| Secondary / meta | 11–13px |
| Citation chip | 11.5px / 500 JetBrains Mono |
| Tab bar label | 11px / 600 |
| Stat value | 18px / 600 Source Serif 4 |
| Stat label | 11px / 500 JetBrains Mono |

No UI text goes below **11px**: badges, type labels and citation markers included.

## Radii

| Token | Value | Used for |
|-------|-------|----------|
| `--radius-sm` | `6px` | Tag chips |
| `--radius-md` | `8px` | Icon buttons, error-card buttons |
| `--radius-lg` | `9px` | Filter chips, scrollbar, panel rail button |
| `--radius-input` | `10px` | Inputs, settings fields |
| `--radius-button` | `11px` | Buttons, avatars, theme toggle, reading tile |
| `--radius-card` | `14px` | Settings cards, chat composer |
| `--radius-brand` | `17px` | Login brand tile |
| `--radius-panel` | `18px` | Login card, campaign cards |
| `--radius-rail` | `18px` | Nav rail, mobile sheet top |
| `--radius-bar` | `4px` | Progress bars |
| `--radius-thumb` | `7px` | Document type tile, citation chips, reply actions |
| `--radius-tile` | `12px` | Document rows, icon tiles, error card |
| `--radius-zone` | `16px` | Upload drop zone |
| `--radius-pill` | `999px` | Record-page pills (relationship, short facts) |

User chat bubble: `14px 14px 4px 14px`. Assistant replies have no bubble.

## Shadows

Shadows are for depth only: no accent glows. They take their colour from `--sh` and their strength from `--sha` (dark `0 0 0` / `1`;
light a warm `60 45 25` / `.22`), so one token reads right in both themes.

| Token | Value | Used for |
|-------|-------|----------|
| `--shadow-card` | `0 20px 50px rgb(var(--sh) / calc(.55 * var(--sha)))` | Login card, hovered campaign card |
| `--shadow-rail-collapsed` | `0 12px 30px … .5` | Nav rail, collapsed |
| `--shadow-rail-expanded` | `0 30px 80px … .75` | Nav rail, expanded |
| `--shadow-sheet` | `0 -24px 60px … .6` | Mobile More sheet, mobile AI panel |

## Layout

| Token | Value |
|-------|-------|
| `--header-height` | `72px` |
| `--rail-width-collapsed` | `64px` |
| `--rail-width-expanded` | `232px` |
| `--rail-column` | `76px` (grid column reserving rail space) |
| `--rail-offset-left` | `18px` |
| `--panel-width` | `400px` |
| `--panel-width-collapsed` | `56px` (the "Ask Quillbert" rail) |
| `--panel-height-mobile` | `86vh` (AI panel bottom sheet) |
| `--tabbar-height` | `calc(64px + env(safe-area-inset-bottom))` |
| `--main-padding` | `28px 32px 48px` (desktop) |
| `--main-padding-mobile` | `20px 18px calc(90px + env(safe-area-inset-bottom))` |

Workspace grid: `grid-template-columns: 76px minmax(0,1fr) <400px|56px>`, rows `72px`
then content. Header spans all columns with `padding: 0 20px 0 100px` — the left padding
clears the floating rail.

## Motion

| Token | Value | Used for |
|-------|-------|----------|
| `--ease` | `cubic-bezier(.4,0,.2,1)` | Transitions |
| `--ease-spring` | `cubic-bezier(.2,.8,.2,1)` | Pops, nav hover, card tilt return |
| `--transition-rail` | `width .26s var(--ease), padding .26s` | Rail expand/collapse |
| `--transition-panel` | `grid-template-columns .28s var(--ease)` | AI panel open/collapse |
| `--transition-sheet` | `transform .3s var(--ease)` | Mobile AI panel |
| `--transition-fast` | `all .15s` | Hover states |

Keyframes (all in `tokens.css`):

| Name | Does | Used for |
|------|------|----------|
| `rise` | fade in from `translateY(8px)` | Views (.3s), live messages (.25s), sheets, error card |
| `blink` | opacity 1 → 0 → 1, `step-end` | Streaming cursor, 7×15px accent block |
| `qb-ink` | opacity 0 in `--accent` → visible → cools to ink | Each streamed word, .9s |
| `qb-pop` | rise with overshoot (`scale .92 → 1.03 → 1`) | Citation chips (.45s, staggered .12s), campaign cards (.6s) |
| `qb-ring` | ring scales `.6 → 2.2` while fading | Reading indicator pulse, 1.8s |
| `qb-scribble` | small rotate/translate wobble | Reading-indicator quill, 1.2s |
| `qb-draw` | `stroke-dashoffset 64 → 0 → -64` | Reading-indicator scribble line, 1.6s |
| `qb-check` | `stroke-dashoffset 14 → 0` | Completed reading step, .4s |
| `qb-flash` | `--accent` wash and outline fading out | Document row a citation chip opened, 2s |
| `qb-spin` | full rotation | Active reading step spinner, .8s linear |
| `qb-bob` | 2px bob with ±2° tilt | Quill mark beside a reply that is still writing, .9s |

Under `prefers-reduced-motion: reduce` every animation and transition runs for `.01ms`
once, the word reveal shows text at once, and the ambient background draws a still frame.

## Breakpoints

| Width | Effect |
|-------|--------|
| `≤900px` | Mobile shell: rail hidden, bottom tab bar, AI panel becomes a bottom sheet with a round FAB, stat grid → 2 columns, stat block → 3 columns, settings → 1 column |
| `≤560px` | Player detail grid → 1 column |

Layout mode is also tracked in JS at the same 900px threshold, because it changes
behaviour (panel defaults closed on mobile), not just styling.

## Backgrounds

Screens have no gradient of their own: the ambient canvas (see
[overview.md](overview.md#ambient-background-and-theme)) draws behind them on
`--surface-app`.

Placeholder imagery (campaign banners, portraits) uses diagonal stripe gradients between
two surface colors until a user image is uploaded.
