---
title: "ADR-0057: A checked adventure is made editable in one call that keeps the file and the fixes apart"
status: "Accepted"
date: "2026-12-29"
authors: "Piotr Mieszczak"
tags: ["architecture", "decision", "adventures", "assistant", "ag-ui"]
supersedes: ""
superseded_by: ""
---

# ADR-0057: A checked adventure is made editable in one call that keeps the file and the fixes apart

## Status

Proposed | **Accepted** | Rejected | Superseded | Deprecated

Extends [ADR-0053](adr-0053-adventure-review.md) (one call over the whole file) and
[ADR-0054](adr-0054-written-adventures.md) (the form, and nothing saved but by the GM). Both stand.

## Context

- **CON-001**: The check finds plot holes and ideas to fix them, and then the GM has to retype the
  adventure to use them.
- **CON-002**: A rewritten adventure mixes three voices: the file's words, a summary of them, and
  inventions. BND-008 asks that an invention never reads as fact.
- **CON-003**: A model asked to rewrite a long text leaves parts out without saying so, and repairs
  things nobody asked it to.
- **CON-004**: A stored file is never changed, and no model reads it on upload (ADR-0002).

## Decision

1. **One more whole-file call, on request.** `POST …/documents/{id}/adventure` sends the pages the
   check read, its scenes and only the ticked fixes. It answers in two lists: the *outline*, which
   may hold only what the file says, and the *changes*, one per part a fix alters.
2. **The server decides what counts as the file's.** Every scene of the check is in the outline, in
   its order, with the file's own words, whatever the model returned. Read-aloud text stands only if
   it is in the file word for word. A title, level range or place, a premise, background or timeline
   whose words or quote are not in the file is an idea. A person the file does not name is dropped,
   and so is a change that names no ticked fix.
3. **The result opens in the adventure's form, unsaved.** Ideas are dashed gold; the rest says "From
   your file, page 3" or "Summed up from your file, page 3". A changed part shows how it read before.
   Fixes that were not worked in are named. *Create* or *Save changes* is the GM's.
4. **An adventure written here gets the changes only.** The same call returns no outline, and the
   changes go into its form, where one button takes them back.
5. **`pick_fixes` does the same from the chat**: it ticks findings and, when asked, starts the call.

## Consequences

### Positive

- **POS-001**: No scene is lost, and a fix that was not ticked cannot arrive as a change.
- **POS-002**: The GM sees every invention next to what it replaced.

### Negative

- **NEG-001**: A minute or two and a whole-file price again, on top of the check.
- **NEG-002**: A summary is the model's wording. It can repeat a fault of the file, or miss a detail;
  the file's own words are in the scene's GM notes to compare with.
- **NEG-003**: Those notes still hold the text a fix replaced. A scene with a fix says so there.
- **NEG-004**: Names the campaign has no record of are listed in the notes, not linked.
- **NEG-005**: The result lives in the browser, as the check does. A reload before *Create* loses it.

## Alternatives Considered

- **ALT-001: Let the chat draft it with `open_adventure_draft`.** The chat sees a few passages of a
  file, not all of it. Rejected.
- **ALT-002: One rewritten text.** Nobody could tell the file from the fixes. Rejected.
- **ALT-003: A draft card first, as in the chat.** It would show a whole adventure twice, once to read
  and once to edit. Rejected.

## Implementation Notes

- **IMP-001**: `domain/documents/rewrite.py` reads the answer, `application/adventures/rewrite.py` runs
  it, the prompt is `prompts/rewrite.py`. In the browser `domains/adventure/model/rewrite.ts` fills
  the form.
- **IMP-002**: The call shares the check's model settings and its limit of three a minute.
- **IMP-003**: `python -m evals.rewrite` checks an adventure, upgrades it and checks the result; no
  repaired hole may come back in 4 of 5 runs.

## References

- **REF-001**: #315, #218, #219
