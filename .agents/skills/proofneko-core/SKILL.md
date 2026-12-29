---
name: proofneko-core
description: Core rules for ProofNeko — quote verification, local storage, Cloudflare Worker, no accounts. Use for any ProofNeko code change.
---

# ProofNeko core

## Product
ProofNeko turns messy client requests into a proof-checked brief. Live pattern: AI proposes labels; **code** verifies quotes; human decides.

## Invariants (never break)
1. **No proof, no Confirmed.** `Confirmed` requires a non-empty **verbatim substring** quote from the original source text after CRLF/NFC normalization.
2. Anything failing proof checks is **downgraded to Unclear** with an explicit reason (`verify.ts` client + server).
3. **Edits never create Confirmed.**
4. Storage is **browser-only**: `localStorage` key `pn2`, cap about **200 cases / 2 MB**. No user accounts, no cloud sync unless explicitly tasked.
5. **Rules fallback** must work when AI or Turnstile is unavailable.
6. Keep **strict CSP** (no `unsafe-inline` / `unsafe-eval` for scripts). Contact masking before AI calls. Zero user-text logging on server.

## Stack hints
- Cloudflare Workers + TypeScript
- Workers AI (e.g. Llama Scout / Whisper) and optional Groq
- Routes are hash-based: `#/new`, `#/review`, `#/cases`, `#/sample`, etc.
- Deterministic local modules: `rules.ts`, `verify.ts`

## Out of scope unless the user explicitly asks
- Accounts, auth, cloud sync, team sharing
- Payments, invoices, e-sign contracts
- Slack / Gmail / WhatsApp OAuth
- Weakening CSP or quote verification

## How to work
1. Read the specific task acceptance criteria first.
2. Prefer **small diffs**; do not rewrite the whole app.
3. Preserve offline/Rules path.
4. After changes, state: files changed, how to test, residual risks.

## Done report template
- Files changed:
- Acceptance: pass/fail per bullet
- Residual risks:
