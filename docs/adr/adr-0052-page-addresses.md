---
title: "ADR-0052: Every page has an address, and an address gives no access"
status: "Accepted"
date: "2026-12-29"
authors: "Piotr Mieszczak"
tags: ["architecture", "decision", "frontend", "routing", "security", "ag-ui"]
supersedes: ""
superseded_by: ""
---

# ADR-0052: Every page has an address, and an address gives no access

## Status

Proposed | **Accepted** | Rejected | Superseded | Deprecated

Builds the routing that ADR-0001 named, on React Router 8 instead of 7. The rest of
ADR-0001 stands. ADR-0011, ADR-0037 and ADR-0046 stand.

## Context

- **CON-001**: The open page, campaign and Settings lived in component state. Reload went back
  to the campaign list, Back had nothing to return to, and nothing could be bookmarked (#7).
- **CON-002**: A click on the rail dropped a half-written NPC without asking. Each page
  guarded only its own buttons.
- **CON-003**: Quillbert opens pages for the GM (ADR-0046) and must never leave unsaved
  writing.
- **CON-004**: Some content may later need a paid plan. The app's code runs in the browser,
  where anything it hides can be found.
- **CON-005**: React Router 8 is current; 7 gets security updates only.

## Decision

**One route table says what each address shows. The server alone decides what may be read.**

1. **Addresses.** `/login`, `/campaigns`, `/library`, `/settings/:tab` and
   `/c/:campaignId/:view`. `:view` is a nav item's id, so the rail, the tab bar and the
   addresses read one list. Ids, never names: a rename breaks no bookmark, and no campaign
   text lands in the browser's history.
2. **The address is the only copy** of which page and campaign are open. Links, Quillbert's
   tools and Back all change it; nothing else holds it.
3. **One guard for unsaved writing.** Leaving a page that would lose it asks first, from a
   link, Back or a reload. Quillbert's tools refuse instead of asking. Sessions and Crucible
   keep their writing between pages, so only closing the tab asks there.
4. **An address gives no access.** The server checks the owner on every request (BND-003). A
   campaign that is missing and one that belongs to someone else read the same: not found.
5. **A paid plan, if one comes, is checked on the server too**, beside the ownership check,
   and for the assistant's tools and context as well. The page keeps its address and says
   what the plan includes. Hiding a page or a nav item is never the lock.
6. **Signed out, the address stays.** Sign-in shows in place and the page follows. Google
   returns to `/`, so the address waits in `sessionStorage` for that one trip.

## Consequences

### Positive

- **POS-001**: Reload, Back, bookmarks and new tabs work on every page.
- **POS-002**: A new page gets its address from its nav item, with nothing else to wire.
- **POS-003**: The chat stays mounted while the page changes, so a reply is not cut off.

### Negative

- **NEG-001**: One more dependency, and its next major version to follow.
- **NEG-002**: The guard uses the browser's own dialog, which cannot be styled.
- **NEG-003**: A single record has no address yet, so reload returns to its list (#317).
- **NEG-004**: My library and Settings sit outside the campaign, so the chat closes when
  Quillbert opens them.

## Alternatives Considered

- **ALT-001: A small hook over the History API.** No dependency, but blocking Back, which
  the browser reports only after it has moved, is the hard part and would be ours to keep
  right. Rejected.
- **ALT-002: TanStack Router.** Typed addresses, but it reverses ADR-0001 for a table of
  seven routes. Rejected.
- **ALT-003: The data loaders of React Router.** TanStack Query already loads and caches
  the data. Not used.

## Implementation Notes

- **IMP-001**: `app/routes.tsx` is the table, `app/paths.ts` builds addresses,
  `app/leaving.ts` is the guard.
- **IMP-002**: A new workspace page goes into `navItems.ts` and `VIEWS`
  (`app/CampaignRoute.tsx`), besides ADR-0046 IMP-002.
- **IMP-003**: A form outside the workspace calls `useUnsavedForm` to be guarded.
- **IMP-004**: Drafts waiting for a campaign's pages are cleared when another campaign
  opens (`app/campaignDrafts.ts`), before its pages can read them.

## References

- **REF-001**: [ADR-0001](adr-0001-react-vite-spa.md)
- **REF-002**: [ADR-0046](adr-0046-screen-awareness.md)
- **REF-003**: [React Router v8](https://remix.run/blog/react-router-v8)
