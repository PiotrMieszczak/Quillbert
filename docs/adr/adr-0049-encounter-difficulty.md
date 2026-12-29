---
title: "ADR-0049: Quillbert sizes a fight by the SRD budget, and the GM's own rule wins"
status: "Accepted"
date: "2026-12-29"
authors: "Piotr Mieszczak"
tags: ["architecture", "decision", "combat", "crucible", "ag-ui"]
supersedes: ""
superseded_by: ""
---

# ADR-0049: Quillbert sizes a fight by the SRD budget, and the GM's own rule wins

## Status

Proposed | **Accepted** | Rejected | Superseded | Deprecated

Extends [ADR-0040](adr-0040-crucible-ag-ui-tools.md). It stands.

## Context

- **CON-001**: Asked for "a big challenge for level 17", Quillbert had no rule for size: it made
  up AC, HP and damage, and nothing on screen said how big the fight was (#296).
- **CON-002**: SRD 5.2.1 has a rule: an XP budget per character by level, for Low, Moderate and
  High (Gameplay Toolbox, *Combat Encounter Difficulty*). SRD 5.1 has no such table, and we hold
  none for Traveller.
- **CON-003**: A GM may build encounters by their own rules. Theirs matter more than the SRD's.
- **CON-004**: A budget says how big a fight is. Who wins comes only from the engine (ADR-0038).

## Decision

1. **The server holds the tables.** The budget, XP by Challenge Rating, and the AC, HP and damage
   SRD creatures of about each rating have. The page and the prompt read the same ones. A model
   never recalls them.
2. **`open_encounter_draft` gains `difficulty`, `rule` and each foe's `cr`.** The prompt lists the
   budget for the campaign's player characters. A character with no level is asked about.
3. **The GM's own rule comes first.** An ask about a fight also searches their documents and
   library for one. Quillbert sizes the fight by it and puts it in `rule` with its Source id,
   which the server turns into the citation. The page names the rule and still shows the SRD's
   count.
4. **The page counts, not the model.** XP and difficulty follow the foes on screen after every
   edit, with what stands out: a rating above the party's level, a crowd, and a foe of
   Quillbert's whose values are far from SRD creatures of its rating. The server counts first:
   a draft over the budget of its own `difficulty` goes back to the model once, with the lower
   ratings that would fit. A second try that fits replaces it. Otherwise the draft stands and
   the page says it is over. A fight sized by the GM's own rule is never sent back.
5. **`set_difficulty` changes only how many of each foe there are**, worked out by the page. When
   those foes cannot fit, nothing changes and it says so. The GM saves (ADR-0011).
6. **Where the system has no budget there is no difficulty field, no CR and no `set_difficulty`.**
   Quillbert says so and points to the forecast. `rule` works everywhere.

## Consequences

### Positive

- **POS-001**: "A hard fight" means the same thing to Quillbert, the page and the rulebook.
- **POS-002**: A right CR cannot hide a wrong stat line.

### Negative

- **NEG-001**: The prompt grows by both tables in a D&D 2024 campaign.
- **NEG-002**: Few SRD creatures have a high rating, so ranges there are borrowed from the
  neighbouring ratings and are wide.
- **NEG-003**: The page cannot check a fight against the GM's own rule. It only names it.
- **NEG-004**: An ask about a fight costs one more search, and an oversized draft one more
  model call.

## Alternatives Considered

### Size the fight by running the engine until the odds fit

- **ALT-001**: **Description**: Change the foes until the party wins, say, 7 of 10 fights.
- **ALT-002**: **Rejection Reason**: It is not the rule the GM knows, takes many runs, and would
  make a simplified engine (ADR-0038 decision 5) the judge of what "hard" means.

### Trust the prompt to keep the model in budget

- **ALT-005**: **Description**: Ask it to add the XP up, or list groups of foes that fit.
- **ALT-006**: **Rejection Reason**: Tried both with the real model: 6 of 10 fights fitted
  either time.

### Correct Quillbert's draft to the budget without asking

- **ALT-003**: **Description**: The page changes the counts of a draft that missed its size.
- **ALT-004**: **Rejection Reason**: The GM may have named the numbers. The page says it missed.

## Implementation Notes

- **IMP-001**: `backend/app/domain/combat/difficulty5e.py` holds the tables and the prompt's lines;
  `GET /campaigns/{cid}/crucible/difficulty` serves them.
- **IMP-002**: `frontend/src/domains/crucible/model/difficulty.ts` counts and resizes.
- **IMP-003**: `cr` is stored with a combatant. It is not part of what the engine reads, so
  changing one leaves a forecast up to date.

## References

- **REF-001**: [ADR-0040](adr-0040-crucible-ag-ui-tools.md): Crucible's tools
- **REF-002**: [ADR-0038](adr-0038-combat-forecasting-prep-tool.md): the engine
- **REF-003**: [SRD 5.2.1](https://www.dndbeyond.com/srd): CC BY 4.0
