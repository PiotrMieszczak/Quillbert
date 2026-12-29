---
title: "ADR-0053: An uploaded adventure is checked whole, in a call of its own, and every finding is quoted"
status: "Accepted"
date: "2026-12-29"
authors: "Piotr Mieszczak"
tags: ["architecture", "decision", "assistant", "adventures", "ag-ui"]
supersedes: ""
superseded_by: ""
---

# ADR-0053: An uploaded adventure is checked whole, in a call of its own, and every finding is quoted

## Status

Proposed | **Accepted** | Rejected | Superseded | Deprecated

Extends [ADR-0042](adr-0042-session-summary-from-whole-log.md) from a session's log to an
uploaded file, and [ADR-0040](adr-0040-crucible-ag-ui-tools.md) decision 3 to one more page.
Both stand. It is not the "critique mode" [ADR-0026](adr-0026-one-assistant-claim-provenance.md)
removed: the chat keeps one prompt, and this is a page with its own call.

## Context

- **CON-001**: A chat turn sees at most 6 passages. "Find the plot holes in this adventure"
  is then judged from fragments, and a hole is often two pages that disagree.
- **CON-002**: A model that hunts for problems invents them. A made-up quote, or a hole the
  text answers on another page, costs the GM's trust at once.
- **CON-003**: A book holds up to a few million characters. Sending it costs money and time,
  and a cut text gives false dead ends.
- **CON-004**: A reply this long takes over a minute. Cloudflare drops a request that is
  silent for 100 seconds.
- **CON-005**: What is not saved by the GM is not indexed (BND-008) and no tool writes to the
  campaign (BND-007).

## Decision

**One endpoint sends every indexed passage of one file to the model, in order, and returns
scenes, plot hooks, plot holes, endings and ideas. The server keeps a finding only when its
quote is in the file. The Check page and the chat's `review_document` tool both start it.**

1. **Input.** `POST /campaigns/{cid}/documents/{id}/review` reads the passages from the
   database, never from search, without the text they repeat from one another. The file may
   be the campaign's or in the GM's own library. The player characters' names, class and bio
   go with it, so ideas can name them; GM notes do not (DEC-004).
2. **Size.** Over 600,000 characters is refused with its length before any call, and the GM
   may give a page range. Nothing is cut silently: the page says which pages were read and
   how many the extraction could not read.
3. **Quotes.** Each scene, hook, hole and ending carries an exact quote. The server finds it
   in the file, whatever its capitals, line breaks and kind of quotation mark, returns the
   file's own words and the page they are on, and drops the finding when it is not there. A
   contradiction needs two different quotes.
4. **Notes first.** The model first lists who does what and why, and where each clue leads,
   with nothing where the text is silent, and looks for holes in that list. The notes are
   thrown away.
5. **Ideas are marked.** A fix and a new hook are ideas and cite nothing.
6. **Nothing is stored.** The review lives in the browser until the GM leaves or reloads. The
   page sends its findings back to the chat in a fixed schema (`review_view`), cut short, so
   "tell me more about the second hole" works.
7. **Gateway.** The call goes through `LLMProvider.review`, on the chat model and its pinned
   zero-retention endpoint (BND-002), at medium reasoning effort, with its own token ceiling
   and a five-minute limit; three a minute per GM. A reply cut by the ceiling or not in the
   asked form is a failure, never "no holes".
8. **Kept open.** The response sends a space every ten seconds until the JSON is ready. A
   refusal comes before that with its own status; a failure of the model comes as
   `{"error": …}` in a `200`.

## Consequences

### Positive

- **POS-001**: Every finding can be checked: it shows the words and the page.
- **POS-002**: No table, no migration, and nothing in search that the GM did not write.

### Negative

- **NEG-001**: A quote proves the words exist, not that the reading of them is right. The GM
  judges each finding, and may still see one that another page answers.
- **NEG-002**: Two runs on one file differ, and a reload loses the review.
- **NEG-003**: A check costs more than a chat reply and is logged only, as in ADR-0042.
- **NEG-004**: The findings the chat reads come from the browser. A tampered page could only
  mislead its own GM's chat; they are fenced as data.
- **NEG-005**: A client must look for `error` in a `200`.

## Alternatives Considered

- **ALT-001: Judge from search results in the chat.** No new call, but it is CON-001. Rejected.
- **ALT-002: Split a long book and merge the reviews.** The two pages that disagree fall into
  different parts. Rejected; a page range is honest about what was read.
- **ALT-003: Store reviews.** It needs a table and rules for a file that is replaced. A GM who
  wants to keep one saves it as a note (#91). Rejected for the MVP.
- **ALT-004: A background job the page polls.** Survives a closed tab, but needs the store of
  ALT-003. Revisit if checks regularly pass five minutes.
- **ALT-005: Low effort, as the chat uses.** Faster by half, and it left out the holes where
  someone acts for no reason. Rejected.

## Implementation Notes

- **IMP-001**: `app/domain/documents/review.py` holds the limit, the passages and the reading
  of the reply; `application/documents/review_document.py` the use case;
  `adapters/llm/prompts/review.py` the prompt; `application/assistant/review_screen.py` the
  findings in the chat's prompt.
- **IMP-002**: `python -m evals.review` runs invented adventures with planted holes, in English
  and Polish, and a sound one, on the real model. Run it after a change to the prompt.

## References

- **REF-001**: [ADR-0026](adr-0026-one-assistant-claim-provenance.md)
- **REF-002**: [ADR-0040](adr-0040-crucible-ag-ui-tools.md)
- **REF-003**: [ADR-0042](adr-0042-session-summary-from-whole-log.md)
- **REF-004**: [ADR-0046](adr-0046-screen-awareness.md)
