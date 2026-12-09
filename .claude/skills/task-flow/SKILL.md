---
name: task-flow
description: The flow for any piece of work in this repository - research, then an issue with acceptance criteria, then the project board, then a branch and PR wired to that issue, then keeping the issue true until merge. Use when starting a new task, opening an issue, asking "what should I work on", picking work off the board, when a request arrives as a bare feature idea with no issue behind it, and whenever scope changes mid-branch.
model-hint: sonnet
---

# Task flow

Five stages. Each produces an artefact the next one consumes, so work never starts from a
sentence in a chat window, and the issue stays true without anyone asking for an update.

```
Research  →  Issue  →  Board  →  Branch + PR  →  Keep in sync
 options      goal,     Research    CI + PR Agent   scope changes
 and risks    scope,    → Ready →   + Issue link    land in the
              criteria  In progress check           issue, not in
                        → Review                    chat
                        → Done
```

**Issues are the source of truth; the board is a view over them.** State lives in the board
column, type lives in the label (`enhancement`, `bug`, `documentation`). Nothing else.

**The rule that makes it worth the ceremony:** an issue without acceptance criteria is a
wish, not a task. If you cannot write down what "done" looks like, the research stage is
not finished.

## Levels

Three, using GitHub's native sub-issues — `addSubIssue`, not labels or title prefixes. The
parent shows its own progress (`2/5`), so the level is visible without anything to keep in
sync.

| Level | Is | Example |
|-------|----|---------|
| **Epic** | A capability a user would name | Dashboard page · Integrate AI |
| **Story** | One slice of it, shippable on its own | Frontend dashboard page · AI chat agent |
| **Subtask** | A question to answer or a piece to build | Routing shape · Empty state |

Use the REST endpoint; cloud sessions cannot call GraphQL. `sub_issue_id` is the child's
database `id`, not its number:

```bash
child_id=$(gh api repos/PiotrMieszczak/Quillbert/issues/<child> --jq .id)
gh api repos/PiotrMieszczak/Quillbert/issues/<parent>/sub_issues -F sub_issue_id="$child_id"
```

**State lives in the board column, never in the title.** A title prefixed `research:` goes
stale the moment the card moves to Ready. The column already says where it is.

**An epic needs no criteria of its own.** It closes when its stories close, so keep its
body to goal, scope, and a short done-when list. The detail belongs to the children.

## 1. Research

Find out what actually has to change before proposing how.

- Read the `docs/` pages the task touches — one or two, per [CLAUDE.md](../../../CLAUDE.md)
- Grep the code the change would land in. Name real files, not guesses
- Check whether an ADR already decides this. If the task contradicts one, that is the
  finding — say so before writing the issue
- List the options with their trade-offs, and the risks of each

Output is not a commit. It is the material the issue is written from.

## 2. Issue

Five sections. Skip none — an empty section is itself information.

```markdown
## Goal
One sentence. What changes for the user or the system.

## Context
Why now. Link the docs pages and ADRs the research turned up.

## Scope
In scope: ...
Out of scope: ...

## Acceptance criteria
- [ ] Observable, checkable statements
- [ ] Written so someone else could verify them without asking you

## Open questions
Anything unresolved. "None" is a valid answer.
```

Create it:

```bash
gh issue create --title "..." --body-file issue.md --label enhancement
```

**Acceptance criteria are the deliverable of this stage.** Cite `AC-0nn` ids from
[docs/mvp-scope.md](../../../docs/mvp-scope.md) where one already covers the work, rather
than inventing a parallel vocabulary.

## 3. Board

The issue goes on the project board, in `Research` if it needs more work, `Ready` if the
criteria are agreed.

Columns: **Research → Ready → In progress → Review → Done**

**You rarely move a card by hand.** The board ("DM Assistant") and
`.github/workflows/issue-link.yml` do it:

| Event | Card goes to | By |
|-------|-------------|----|
| Issue opened in this repo, or added as a sub-issue | the board | board workflow *Auto-add* |
| Draft PR with `Closes #N` | In progress | Issue link Action |
| PR ready for review | Review | Issue link Action |
| Issue closed, or PR merged | Done | board workflows *Item closed*, *Pull request merged* |

Move a card yourself only for Research → Ready, which is a judgement, not an event.

To add an issue by hand (needs a token with project scope, so not from a cloud session):

```bash
gh project item-add <number> --owner PiotrMieszczak --url <issue-url>
```

> **Two prerequisites, both one-off.** `gh project` needs gh **2.31+** — Debian's apt
> package is pinned at 2.23, so install from `cli.github.com/packages` rather than
> `apt install gh`. The token also needs project scope:
> `gh auth refresh -s project,read:project`. Without both, add the card from the board UI;
> the flow does not depend on the CLI path.

Move the card when the work moves. A board that lags the branch is worse than no board.

## 4. Branch and PR

Branch names carry the type and the issue:

```
feat/<issue>-<slug>      fix/<issue>-<slug>      chore/<issue>-<slug>
ci/<slug>                docs/<slug>
```

```bash
git checkout -b feat/12-adventure-clue-board
```

Open the PR against `main`, linked so the issue closes on merge:

```bash
gh pr create --fill --base main --body "Closes #12"
```

`Closes #12` is what ties the two together. The **Issue link** check fails a PR without
it; a PR that truly has no issue (a typo, a version bump) gets the `no-issue` label instead.
Release-please PRs are exempt.

**Stacked PRs:** GitHub only honours `Closes #N` on merges into `main`. The Issue link
Action closes the issues of a PR merged into any other branch, so a story PR stacked on an
epic branch still closes its story.

**After merge:** the branch is deleted (repo setting *Automatically delete head branches*),
the issue closes, the card reaches Done. Nothing to clean up by hand.

On the PR, automatically:

- **CI** — lint, test, build (`.github/workflows/ci.yml`)
- **PR Agent** — review on `/review`, description on `/describe`
  (`.github/workflows/pr-agent.yml`)

Use the template in [.github/pull_request_template.md](../../../.github/pull_request_template.md):
What / Heads-up / Deferred.

## 5. Keep the issue in sync

The issue describes what the branch delivers, until it merges. When development changes
that, update the issue in the same turn, without being asked:

| What changed | Do |
|-------------|----|
| Scope or an acceptance criterion moved | Edit the issue's Scope and criteria. Do not leave the old text and explain it in chat |
| A criterion is met on the branch | Tick its box |
| New work found that this PR will not do | New sub-issue under the same parent, linked from the PR's Deferred section |
| Planned work dropped | Close that sub-issue as *not planned*, with one line why |
| The PR now delivers another issue too | Add `Closes #M` to the PR description |

A `git push` triggers a reminder (`.claude/hooks/issue-sync-reminder.py`) to run this check.
If nothing changed, do nothing; the check is cheap and silence is the right answer.

**Footer caveat.** Issue and PR text written through `gh api` from a cloud session gets a
"Generated by Claude Code" footer added by the environment. Piotr's rule is no attribution,
so prefer doing issue writes from a session on his Mac (Remote Control), where `gh` is his
own. From the cloud, still keep the issue true, and say in the thread which issues carry
the footer so he can strip it.

## One-off setup

Done once by Piotr; the flow degrades gracefully without the last two.

1. Repo: *Settings → General → Automatically delete head branches* on.
2. Board *Workflows* tab: enable *Auto-add to project* (filter `repo:PiotrMieszczak/Quillbert
   is:issue`), *Auto-add sub-issues to project*, *Item closed* → Done,
   *Pull request merged* → Done.
3. For the In progress / Review moves: a classic PAT with `project` and `repo` scopes as
   repository secret `PROJECT_TOKEN`, and the board's number as repository variable
   `PROJECT_NUMBER`. Status names default to `In progress` and `Review`; override with
   `PROJECT_STATUS_IN_PROGRESS` / `PROJECT_STATUS_REVIEW` if the board's differ.
4. Create the `no-issue` label.

## Where this bends

**A one-line fix does not need four stages.** A typo, a dead link, a version bump — commit
it. The flow exists for work whose scope is arguable, and a fix with no arguable scope is
not that.

**Research can end the task.** "This is already handled by X" is a complete outcome. Close
it with that as the reason rather than manufacturing an issue to justify the time.

**A stale issue is a bug.** If you find an open issue whose work already shipped, close it
with the PR that shipped it.

**An issue may be split.** If the acceptance criteria need more than about five checkboxes,
it is probably two issues. Splitting at issue time is cheap; splitting mid-branch is not.
