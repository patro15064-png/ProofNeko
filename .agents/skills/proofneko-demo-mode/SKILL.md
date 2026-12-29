---
name: proofneko-demo-mode
description: Implement or fix ProofNeko demo mode, Turnstile bypass for demos, and Rules-only banner. Use for Turnstile, demo flags, or Analyse fallback UX.
---

# Demo mode + Turnstile honesty

Load **proofneko-core** constraints as well.

## Goal
Demos and automated checks must not look broken when Turnstile cannot be completed. Production must stay protected.

## Implement
1. **Demo mode** on when any of:
   - URL query `?demo=1`
   - `localStorage.pn_demo === "1"`
   - Optional build/env flag if the project already has one
2. When demo mode is active on Analyse:
   - Bypass Turnstile **or** use Cloudflare test keys if configured
   - Prefer full AI path if available; else Rules is OK
3. When analysis is **Rules-only because verification failed** (not manual checklist):
   - Show a **persistent, dismissible banner** on Review:
     `AI locked — complete verification for quote-verified analysis`
   - Offer retry / re-analyse
   - Toast alone is not enough
4. Privacy page: one sentence that demo mode may skip bot checks and is for demos only.
5. **Production without demo** still requires Turnstile as today.

## Do not
- Remove Turnstile from production
- Fake AI JSON responses
- Change quote verification rules

## Acceptance
- `?demo=1` → Analyse completes without human widget (or with test keys)
- Without demo → Turnstile still required
- Failed verification → persistent Review banner
- Manual checklist path unchanged
