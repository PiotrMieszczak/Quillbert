---
title: "ADR-0044: Crucible reads sheets in the GM's language and says what it could not read"
status: "Accepted"
date: "2026-12-29"
authors: "Piotr Mieszczak"
tags: ["architecture", "decision", "combat", "crucible", "ag-ui"]
supersedes: ""
superseded_by: ""
---

# ADR-0044: Crucible reads sheets in the GM's language and says what it could not read

## Status

Proposed | **Accepted** | Rejected | Superseded | Deprecated

Extends [ADR-0038](adr-0038-combat-forecasting-prep-tool.md) decision 5 and
[ADR-0040](adr-0040-crucible-ag-ui-tools.md) with a fifth tool. Both stand.

## Context

- **CON-001**: A sheet is free text in the GM's language. `2k6+5`, `1. poziom: 4`,
  `Mądrość` and `Kula ognia` were read as 2 damage, no slots, a modifier of 0 and an
  unknown spell. A level 17 party lost 1,000 fights of 1,000 (#294).
- **CON-002**: Nothing on the page said so. A number read wrong looks like a number.
- **CON-003**: No model may read or resolve anything for the engine (ADR-0038 decision 2).
- **CON-004**: A sheet has no field for the number of attacks a turn.
- **CON-005**: A saved encounter is a snapshot, so it keeps the values read before a fix.

## Decision

1. **Polish and English, by rule.** Dice, slots and abilities are parsed in both. The D&D
   pack holds the Polish names of the spells it knows, matched without case, accents or
   word order. No model call.
2. **Unreadable is empty, never less.** Damage that cannot be read in full is left blank,
   and setup asks for it. It never becomes a smaller number.
3. **Worked-out values say so.** Attacks a turn come from the class and level (SRD class
   tables), Extra Attack or Multiattack. Setup shows where the number came from, and the
   GM can change it. A missing save, initiative, spell bonus or DC follows from the ability.
4. **What is left out is named.** Every feature, defence and spell the pack ignores is under
   Not modelled, and `leftOut` names the party members who fight without spells of theirs.
   A fighter with nothing to fight with is refused, with the reason.
5. **`reread_sheets`** takes every value from the sheets again, in setup only. It is the
   *Read the sheets again* button. It saves nothing and does not act over unsaved edits.
6. **The view carries `missing`**, what still keeps the fight from running, so Quillbert can
   say it. The same fixed-schema rule applies (ADR-0040 decision 3).

## Consequences

### Positive

- **POS-001**: The reported party, read again from its sheets, wins more than 700 of 1,000
  on the same seed. A test holds it.
- **POS-002**: Traveller fights are unchanged, event for event.

### Negative

- **NEG-001**: D&D fights can differ from before on the same seed, so the engine version is
  now 0.2 and a saved encounter says it last ran on another.
- **NEG-002**: A third language needs its own words added by hand.
- **NEG-003**: A multiclass character without levels per class gets one attack, and the GM
  sets the number.

## Alternatives Considered

### Let the model translate the sheet

- **ALT-001**: **Description**: Quillbert turns a sheet into engine values.
- **ALT-002**: **Rejection Reason**: Breaks ADR-0038 decision 2. The odds would rest on
  values nobody can check.

### Correct saved encounters in place

- **ALT-003**: **Description**: A migration re-reads every saved snapshot.
- **ALT-004**: **Rejection Reason**: It would write over values the GM typed. The button
  leaves that to the GM.

## Implementation Notes

- **IMP-001**: `frontend/src/domains/crucible/model/prefill.ts` reads the sheet;
  `backend/app/domain/combat/rules5e.py` holds the spell names, `engine.py` the checks.
- **IMP-002**: `prefill.test.ts` and `tests/domain/combat/test_sheet_values.py` hold the
  three reported sheets, on either side of the HTTP call.

## References

- **REF-001**: [ADR-0038](adr-0038-combat-forecasting-prep-tool.md): the engine
- **REF-002**: [ADR-0040](adr-0040-crucible-ag-ui-tools.md): the tools and the view
- **REF-003**: [SRD 5.1 and 5.2.1](https://www.dndbeyond.com/srd): CC BY 4.0
