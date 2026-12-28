---
title: "ADR-0042: A session's summary is drafted from its whole log"
status: "Accepted"
date: "2026-12-27"
authors: "Piotr Mieszczak"
tags: ["architecture", "decision", "assistant", "sessions", "ag-ui"]
supersedes: ""
superseded_by: ""
---

# ADR-0042: A session's summary is drafted from its whole log

## Status

Proposed | **Accepted** | Rejected | Superseded | Deprecated

Meets the "fetch-and-transform" shape of [ADR-0011](adr-0011-assistant-tools.md) for
sessions without its `get_session` tool. ADR-0011, ADR-0026 and ADR-0037 stand.

## Context

- **CON-001**: AC-012: "Summarise last session" is drawn from that session's record. A chat
  turn sees at most `retrieval_top_k` (6) passages, so it would summarise a long log from
  fragments and never say so.
- **CON-002**: A UI tool call ends the run and nothing comes back to the model (ADR-0037
  decision 3), so the chat turn cannot fetch the log and then write from it.
- **CON-003**: A reply is a cited fact or a marked idea, paragraph by paragraph (ADR-0026),
  and nothing unsaved is indexed (BND-008).
- **CON-004**: A saved summary is itself a campaign source (DEC-019). An invention saved
  there would later be cited as something that happened.
- **CON-005**: A log may hold 100,000 characters; every one sent costs money and time.

## Decision

**One endpoint sends the whole saved log to the model in one call of its own and returns a
draft. The Summarise button and the chat's `summarise_session` tool both start it, on the
Sessions page.**

1. **Input.** `POST …/sessions/{id}/summary-draft` reads the log from the session record,
   never from search. Every line that holds text is numbered `[L1]`, `[L2]`… inside a
   fence with a random key. No other campaign material is sent.
2. **Size.** A log over 60,000 characters is refused with its length and the limit, before
   any call. It is never cut. A reply that hits the token ceiling is a failure, not a
   short summary.
3. **Citations.** Each paragraph names the lines it rests on. The server drops a number
   the log does not have. A paragraph left with none, or one marked "Idea:", is an idea.
   A draft with no cited paragraph at all is refused.
4. **Nothing is stored.** The draft lives in the browser until the GM clicks **Save
   summary** (BND-007). Save and Edit take the cited paragraphs only; ideas are shown and
   left behind (CON-004).
5. **From the chat.** `summarise_session` names a session or means the open one. The
   browser opens it and starts the draft there; it refuses over unsaved writing. The chat
   writes no summary itself.
6. **Gateway.** The call goes through `LLMProvider.summarise`, on the chat model and its
   pinned zero-retention endpoint (BND-002), six a minute per GM.

## Consequences

### Positive

- **POS-001**: The summary comes from the record, and each statement can be checked: its
  number selects the line in the log.
- **POS-002**: The chat turn keeps its one model call, and its prompt does not grow with
  the log.

### Negative

- **NEG-001**: "Summarise last session" costs two calls: the turn that picks the tool and
  the summary.
- **NEG-002**: A citation shows which line a paragraph names, not that the line supports
  it. The GM reads the draft before saving; that is the check.
- **NEG-003**: The call has no message, so its model, tokens and cost are logged only, as
  source routing's are (ADR-0035 NEG-001).

## Alternatives Considered

### Put the whole log in the chat turn

- **ALT-001**: **Description**: Detect a summary request and add the session's log to the
  turn's Sources.
- **ALT-002**: **Rejection Reason**: Something must decide which session is meant before
  the model runs, and a wrong guess sends a whole log on an unrelated question.

### A server-run `get_session` tool

- **ALT-003**: **Description**: The model calls the tool, reads the log and answers in the
  same turn, as ADR-0011 planned.
- **ALT-004**: **Rejection Reason**: Needs the tool-result step the turn does not have
  (#168), and the answer would be chat text the GM copies by hand. It can still come later.

### Summarise a long log in parts

- **ALT-005**: **Description**: Split a log over the limit, summarise each part, then the
  summaries.
- **ALT-006**: **Rejection Reason**: Citations would point at summaries, not at the log.
  Few logs of one evening pass 60,000 characters.

## Implementation Notes

- **IMP-001**: `app/domain/sessions/summary.py` holds the limit, the line numbering and the
  reading of the reply; `application/sessions/draft_summary.py` the use case;
  `adapters/llm/prompts/summary.py` the prompt.
- **IMP-002**: Tests assert that all 200 paragraphs of a long log reach the model, that the
  session and the documents are unchanged after a draft, and that a log over the limit
  makes no call.

## References

- **REF-001**: [ADR-0011](adr-0011-assistant-tools.md)
- **REF-002**: [ADR-0026](adr-0026-one-assistant-claim-provenance.md)
- **REF-003**: [ADR-0037](adr-0037-ag-ui-frontend-tools.md)
