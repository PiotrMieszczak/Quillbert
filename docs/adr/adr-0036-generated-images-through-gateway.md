---
title: "ADR-0036: Generated images go through the Gateway and are drafts"
status: "Accepted"
date: "2026-12-15"
authors: "Piotr Mieszczak"
tags: ["architecture", "decision", "llm", "images", "cast"]
supersedes: ""
superseded_by: ""
---

# ADR-0036: Generated images go through the Gateway and are drafts

## Status

Proposed | **Accepted** | Rejected | Superseded | Deprecated

## Context

- **CON-001**: The MVP has the assistant drafting NPCs and factions (#166, #168). A
  drafted record has no face. Portraits are upload-only today
  (`application/cast/portrait.py`), and factions have no image at all.
- **CON-002**: [ADR-0019](adr-0019-openrouter-privacy-routing.md) makes OpenRouter the
  only provider, restricted to zero-retention endpoints, and fails closed. It was written
  for text. OpenRouter now serves image models through `POST /api/v1/images`.
- **CON-003**: With `provider.zdr: true`, OpenRouter returns the image inline as
  `b64_json` and keeps no copy. Its signed-URL output and async jobs need a stored copy,
  so they are not available under ZDR.
- **CON-004**: Of the image models listed on 2026-12-13, only Google's are served on a
  Vertex endpoint the existing allowlist accepts, and only on `google-vertex/global`.
  `google/gemini-3.1-flash-lite-image` cost $0.034 for one 1K image in a test.
- **CON-005**: [ADR-0011](adr-0011-assistant-tools.md) and BND-007: AI output is a draft
  the GM accepts. [ADR-0028](adr-0028-safety-without-surveillance.md) asks for limits, a
  daily model-cost cap and flag-only screening of generated output.

## Decision

**Image generation is a second Gateway capability, under the same zero-retention
routing as chat. A generated image is a draft until the GM accepts it, and only then
becomes a portrait or emblem.**

1. **Port and adapter.** An `ImageGenerator` port beside `LLMProvider`, with an
   `OpenRouterImages` adapter and a fake. Nothing outside `adapters/llm/` calls an image
   API (BND-002).
2. **Routing.** Every request pins one allowlisted provider with `only`, `zdr: true`
   and `allow_fallbacks: false`, and asks for `b64_json`. `data_collection: deny` is left
   out, as in the embedder, because it also excludes Vertex. The model and provider are configuration (`image_model`, `image_provider`); defaults
   `google/gemini-3.1-flash-lite-image` on `google-vertex/global`, 1K, one image.
3. **Prompt.** Composed on the server from the record's saved fields (never GM notes,
   DEC-004) and a style preset, behind a fixed prefix (a fictional character or emblem, no lettering).
   The GM sees and may edit the prompt before generating. The prompt is versioned with
   the others (docs/assistant-prompts.md).
4. **Trigger.** Only a GM's click generates. The assistant may propose a prompt; it never
   generates on its own.
5. **Draft, then accept.** A generated image is returned to the browser and stored
   nowhere. "Use this portrait" then Save uploads it through the same use case as any
   upload, flagged `generated`, and the record keeps an AI-generated mark until another
   image replaces it. A draft the GM leaves is simply gone, so nothing needs sweeping.
6. **Bytes.** Stored as returned, checked by bytes for PNG, JPEG or WebP, under the
   portrait cap. No re-encoding, as for uploads
   ([ADR-0033](adr-0033-map-image-and-rendering.md) decision 3).
7. **Limits.** A per-user daily generation quota and a global daily spend cap summed from
   each generation's reported cost. Exceeding either answers 429 before any request
   (ADR-0028 decision 1). A refused or failed generation does not count. The counts
   live in the API process for now and reset on restart, so the OpenRouter key carries
   its own spending limit as the backstop.
8. **Safety.** A provider block (`403 content_policy_violation`) gives the GM a plain
   retry message; nothing is stored. Generated images join ADR-0028's flag-only
   screening when it is built.
9. **Not a source.** Images are never indexed or cited. BND-008 is unaffected.

## Consequences

### Positive

- **POS-001**: ADR-0019's privacy guarantee extends to images with no new provider and
  no new routing rule.
- **POS-002**: The draft step keeps BND-007: nothing reaches a record without the GM.
- **POS-003**: Accepting reuses the upload path, so serving, replacing and deleting are
  already built and tested.
- **POS-004**: The spend cap built here is the one ADR-0028 asks for, reusable for chat.

### Negative

- **NEG-001**: Model choice is limited to Google's image models on one region. Cheaper
  models (Flux, Qwen, Seedream) are out until their endpoints are confirmed zero-retention.
- **NEG-002**: Every generation costs money, about $0.03 to $0.07 each at 1K, and the
  GM can regenerate. The quota bounds it; it does not remove it.
- **NEG-003**: The synchronous call holds a request for several seconds.
- **NEG-004**: Generated PNGs are larger than a re-encoded WebP would be (decision 6).
- **NEG-005**: The quota and cap reset when the API restarts (decision 7). Moving them
  to Postgres belongs with ADR-0028's spend cap.
- **NEG-006**: The browser uploads the accepted bytes, so the AI-generated mark is the
  client's word. It is a label for the GM, not a security property.

## Alternatives Considered

- **ALT-001: Allow non-Google image providers.** Cheaper and more styles. Their
  zero-retention status could not be confirmed, and widening the allowlist is a change to
  ADR-0019. Revisit when an endpoint is on OpenRouter's ZDR list.
- **ALT-002: Signed URLs or async jobs.** Lighter responses. Both require OpenRouter to
  keep a copy, which ZDR forbids (CON-003). Rejected.
- **ALT-003: Write the image straight onto the record.** One step fewer. Breaks BND-007.
  Rejected.
- **ALT-004: Let the assistant generate while drafting an NPC.** Smoother, and spends
  money on images the GM did not ask for. Rejected (decision 4).
- **ALT-005: Re-encode to WebP.** Smaller files; a server-side image step ADR-0033
  avoided. Deferred until storage size matters.
- **ALT-006: Generated maps and location art.** Maps fight the marker model (ADR-0032)
  and come out inconsistent. Location art waits for regions (#215).

## Implementation Notes

- **IMP-001**: Story #216. NPC portraits ship first; faction emblems follow.
- **IMP-002**: The adapter reuses `ZDR_PROVIDERS` and fails closed on a provider outside
  it. A test asserts the routing block and the refusal (ADR-0019 IMP-003).
- **IMP-003**: Factions gain an image key, upload, serve and replace routes on the
  portrait's rules, before generation is wired to them.
- **IMP-004**: `ImageBudget` in `application/cast/portrait_generation.py` counts per
  user and sums reported cost per UTC day. Prompt text is never logged or shown to the
  admin (ADR-0028 decision 2).
- **IMP-005**: Quota and cap values are configuration. Starting values are set in #216.

## References

- **REF-001**: [ADR-0019](adr-0019-openrouter-privacy-routing.md) IMP-003, IMP-004.
- **REF-002**: [ADR-0011](adr-0011-assistant-tools.md), BND-007.
- **REF-003**: [ADR-0028](adr-0028-safety-without-surveillance.md) decisions 1, 2, 4.
- **REF-004**: [ADR-0033](adr-0033-map-image-and-rendering.md) decision 3.
- **REF-005**: OpenRouter image generation and ZDR documentation, read 2026-12-13.
