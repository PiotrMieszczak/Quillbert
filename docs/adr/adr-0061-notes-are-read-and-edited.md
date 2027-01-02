---
title: "ADR-0061: A saved note is read and edited on its own page, and an edit replaces it"
status: "Accepted"
date: "2027-01-02"
authors: "Piotr Mieszczak"
tags: ["architecture", "decision", "documents", "assistant", "memory", "ag-ui"]
supersedes: "ADR-0060 in part (decision 3: no new endpoint)"
superseded_by: ""
---

# ADR-0061: A saved note is read and edited on its own page, and an edit replaces it

## Status

Proposed | **Accepted** | Rejected | Superseded | Deprecated

## Context

- **CON-001**: [ADR-0060](adr-0060-saving-a-note-from-the-chat.md) saves a note as an ordinary upload
  named `note-<title>.md`. Nothing but the file name says it is a note, and the name loses the title's
  capitals and punctuation.
- **CON-002**: No endpoint returns a document's text, so a wrong note could only be deleted, and it
  is cited as fact until then (BND-008).
- **CON-003**: Replies cite passages of a document. A change must not alter what an older reply
  showed ([ADR-0034](adr-0034-marker-text-as-source.md)).
- **CON-004**: The GM wants notes kept apart from uploaded files.

## Decision

1. **A note is a document that says so.** `source` is `note` and the new `title` column holds the title
   as written. It is still a Markdown file, indexed and cited like any other; there is no note table.
2. **Three endpoints under `/campaigns/{cid}/notes`** save, read and replace a note. Listing and
   deleting stay with `/documents`. This replaces decision 3 of ADR-0060.
3. **An edit replaces the document.** The new version is stored first, older replies keep the passage
   they cited, then the old version goes. If a step before that fails, the old note stays. The note
   gets a new id, and its page moves to the new address.
4. **Two saves of one version cannot both win.** The second finds the old version gone, drops its own
   and answers `404`; the page keeps what the GM wrote.
5. **Notes have their own tab** on Documents, and stay out of the lists of files: the campaign's, and
   the adventures to check. A note opens on a page at `documents/<id>`, where a source chip also leads.
6. **Only notes can be edited**, not uploads and not the files made from maps, sessions and adventures.
7. **Quillbert changes a note through `edit_note`**, a browser tool
   ([ADR-0037](adr-0037-ag-ui-frontend-tools.md)) that names words to replace, a paragraph to add or a
   new title. It fills them into the page, marked, and the GM saves (BND-007). It refuses over unsaved
   writing and when the note does not hold the words. `screen_view` carries the open note's id, and
   the server reads the saved text ([ADR-0046](adr-0046-screen-awareness.md)).

## Consequences

### Positive

- **POS-001**: A wrong fact is corrected where it is read, and never cited again once saved.
- **POS-002**: Editing reuses upload, indexing and `keep_citations`.

### Negative

- **NEG-001**: A link to an old version of a note leads nowhere once it is edited.
- **NEG-002**: For the seconds the new version takes to index, neither version is cited.
- **NEG-003**: There is no version history.
- **NEG-004**: Keeping the citations and deleting the old version are two transactions. If only the
  delete fails, the old note stays, but older replies already show their passage as an earlier version.

## Alternatives Considered

- **ALT-001: Tell notes by their file name.** No migration, but an upload named `note-x.md` would be
  editable, and titles would be guessed back from the name. Rejected.
- **ALT-002: Change the document in place.** The id would stay, but its passages would have to change
  under the replies that cite them. Rejected.
- **ALT-003: `edit_note` sends the whole new text.** The model may have seen only part of a note, and
  would drop the rest. Rejected.

## Implementation Notes

- **IMP-001**: `domain/documents/notes.py` is the only place that knows the file's layout;
  `application/documents/notes.py` holds the three use cases.
- **IMP-002**: `frontend/src/domains/library/model/noteEdit.ts` works the tool's changes in, whole words
  only and with any quote style, or changes nothing.
- **IMP-003**: A card in the chat whose note was edited follows it to the new id and loses Undo, which
  would delete the GM's later changes.
- **IMP-004**: The titles reach the prompt as "Existing notes" when the tool is offered.

## References

- **REF-001**: #350, #91
- **REF-002**: [ADR-0060](adr-0060-saving-a-note-from-the-chat.md)
