---
title: "ADR-0058: Quillbert reads an upgraded adventure again before the game master sees it"
status: "Accepted"
date: "2026-12-30"
authors: "Piotr Mieszczak"
tags: ["architecture", "decision", "adventures", "assistant"]
supersedes: ""
superseded_by: ""
---

# ADR-0058: Quillbert reads an upgraded adventure again before the game master sees it

## Status

Proposed | **Accepted** | Rejected | Superseded | Deprecated

Extends [ADR-0057](adr-0057-upgrading-a-checked-adventure.md), which stands: the file and the fixes
stay apart, and only the GM saves.

## Context

- **CON-001**: In 7 of 10 real-model upgrades no picked plot hole came back; the goal is 8. Four rounds
  of changes to the rewrite prompt levelled off there.
- **CON-002**: What fails is the same each time: a clue is explained but never used, a second way needs
  something the party cannot get, the old sentence stays beside the fix.
- **CON-003**: The call that works a fix in also believes it holds.

## Decision

1. **A second call reads the result cold.** It gets the adventure part by part with the changes in it,
   and the picked problems and fixes. It never gets the file.
2. **It repairs only a picked problem that still stands.** A repair replaces the part it names. It
   cannot add a scene, and one that names no picked fix is dropped.
3. **A failure costs only the repairs.** When the call fails or cannot be read, the first result stands.
   With no fix picked there is no second call.

## Consequences

### Positive

- **POS-001**: A fix that was left out gets a second chance.
- **POS-002**: Every change still names its fix and is shown as an idea, repaired or not.

### Negative

- **NEG-001**: An upgrade takes longer and costs a second call.
- **NEG-002**: The same model judges its own work. It can call a hole closed that a check finds again.

## Alternatives Considered

- **ALT-001: More prompt rules in the one call.** Tried four times. Rejected.
- **ALT-002: Run the whole check again and repair what it finds.** It finds new, smaller holes nobody
  picked, and costs two more calls. Rejected.

## Implementation Notes

- **IMP-001**: `repaired` in `application/adventures/rewrite.py`, `as_it_reads` and `read_repairs` in
  `domain/documents/rewrite.py`, the prompt `RECHECK` in `prompts/rewrite.py`.
- **IMP-002**: `python -m evals.rewrite` runs both calls, as the page does.

## References

- **REF-001**: #334, #315
