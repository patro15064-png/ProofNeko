---
name: proofneko-frontend-checklist
description: Pre-merge frontend checklist for ProofNeko UI changes — theme, layout, a11y, responsive. Run after implementing any visible feature.
---

# Frontend acceptance checklist

Use after any UI work. Load **proofneko-theme** + **proofneko-ui-layout**.

## Theme
- [ ] Uses existing accent (orange) — no new brand color
- [ ] Status colors still mean Confirmed / Unclear / Missing
- [ ] Dark panels vs paper surfaces used correctly
- [ ] No external font/CDN added
- [ ] Hardcoded colors only if matching existing tokens

## Layout
- [ ] Feature lives in the placement map (tab / modal / export row / banner)
- [ ] Did not add a random floating panel on Review
- [ ] Primary vs secondary button hierarchy clear
- [ ] Matches spacing/radius of neighboring components

## Responsive
- [ ] 360px: no horizontal scroll
- [ ] Chips/title wrap or ellipsis cleanly
- [ ] Touch targets adequate for primary actions

## A11y / motion
- [ ] Icon-only controls have `aria-label`
- [ ] Focus ring visible on dark UI
- [ ] `prefers-reduced-motion` respected for new animation

## Product chrome
- [ ] Rain/Pause rain still behave
- [ ] Existing tabs still reachable
- [ ] Export / Re-analyse not obscured

## Proof product
- [ ] No UI that implies Unclear/Missing is Confirmed
- [ ] Quotes still visually tied to source where relevant

## Report format
List any failed boxes and fix before claiming done.
