---
name: quote-proof
description: Use when changing brief analysis, rules, masking, or quote verification logic so the Confirmed rule ("No proof, no Confirmed") is never weakened.
---

# Quote Proof

Every change to `src/shared/verify.ts`, `src/shared/rules.ts`, `src/shared/mask.ts`, `src/shared/schema.ts`, `src/worker/analyze.ts`, `src/worker/reply.ts`, or `src/worker/prompts.ts` must preserve this invariant:

> A point may have status `"Confirmed"` ONLY when every quote in `point.quotes` is non-empty and an exact substring of the original request text after CRLF/CR → LF line-ending normalisation and Unicode NFC normalisation, AND the point is neither vague nor contradicted. Otherwise it must be downgraded to `"Unclear"`.

## Procedure

1. Read `src/shared/verify.ts` and `docs/PRD.md` Section 4–5.
2. Make the smallest change needed. Never let user/client edits produce `"Confirmed"`.
3. Never delete or weaken existing tests in `tests/unit/`.
4. Run unit tests:
   `npm.cmd run test:unit`
5. Confirm specifically that unmatched, partial, hallucinated, vague, and contradicted quotes are downgraded to `"Unclear"`, and that ISO dates like `2026-12-28` are not masked as phone numbers.
