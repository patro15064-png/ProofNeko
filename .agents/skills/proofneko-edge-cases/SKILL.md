---
name: proofneko-edge-cases
description: Harden ProofNeko edge cases — short input, storage full, empty review, unknown routes, no crashes.
---

# Edge-case guards

Load **proofneko-core**.

## Required guards
| Case | Expected |
|------|----------|
| Analyse &lt; 20 chars | Blocked with clear message |
| Only greetings ("Hi") | Completes; mostly Missing/Unclear; no throw |
| Prompt-injection preset | No Confirmed on instruction-like text |
| Re-analyse with empty source | Safe no-op or error; do not corrupt storage |
| localStorage full / cap | Message like "Storage full — delete a case"; no silent corruption |
| `#/review` no active case | Empty state → links to `#/cases` and `#/new` |
| Unknown hash route | Friendly 404 → Start a case + My cases |

## Also
- Mobile: no horizontal overflow at 360px; title ellipsis/line-clamp
- `prefers-reduced-motion`: pause continuous rain canvas
- `aria-label` on icon-only controls (Camera, Dictate, Pause rain)

## Acceptance
Each row fails gracefully; no uncaught exceptions on those paths.
