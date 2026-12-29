---
name: proofneko-submission
description: 60-second demo path from landing and docs/SUBMISSION.md for judges.
---

# Demo path + SUBMISSION.md

Load **proofneko-core** and **proofneko-demo-mode**.

## 60s demo
Landing control **Run 60s demo** / **Open demo case**:
1. Enable demo mode (`pn_demo` / `?demo=1`)
2. Load Messy WhatsApp preset (or fixed demo text)
3. Accept consent only in demo mode
4. Run analyse
5. Navigate to Review
6. Optional callouts: proof line, Cost of Guessing, one Confirmed quote

Do **not** fake AI outputs — real Rules or AI only.

## docs/SUBMISSION.md must include
- Problem (vague briefs → rework)
- Solution (AI proposes, code verifies, human decides)
- Live URL; browser-local storage
- AI vs deterministic (`verify.ts`, `rules.ts`)
- How to demo with/without Turnstile
- Non-goals: no accounts; not a legal contract tool

## Acceptance
- Cold path from landing reaches Review under demo mode
- SUBMISSION.md matches real behavior
- Non-demo production still requires normal consent + Turnstile
