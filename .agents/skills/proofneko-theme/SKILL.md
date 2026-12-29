---
name: proofneko-theme
description: ProofNeko visual theme system — noir detective palette, tokens, typography, rain chrome. Use before any UI change, new component, or feature surface so styling stays consistent.
---

# ProofNeko theme (source of truth)

Load **proofneko-core** with this skill for any visual work.

## Design identity
- **Mood:** Noir detective case file — dark stage, orange accent, paper cards, rain atmosphere.
- **Not:** Generic SaaS purple gradient, random neon, cluttered dashboards, multiple competing accent colors.

## Color tokens (prefer CSS variables if they exist; otherwise match these roles)

| Role | Use |
|------|-----|
| `--bg-void` / near-black stage | Page background behind rain |
| `--surface-panel` | Dark elevated panels (forms, Cost of Guessing, cards) |
| `--surface-paper` | Light “case file” paper (source request, sticky notes) |
| `--text-primary` | High-contrast text on dark |
| `--text-muted` | Secondary labels on dark |
| `--text-on-paper` | Ink on paper surfaces |
| `--accent` | Orange CTAs, active chips, key highlights (existing brand orange) |
| `--confirmed` | Green for Confirmed |
| `--unclear` | Amber/gold for Unclear |
| `--missing` | Red/rose for Missing |
| `--border-subtle` | Low-contrast borders on dark panels |
| `--focus-ring` | Visible focus on dark (do not remove) |

**Rules**
- One accent family (orange). Do not introduce a second brand color for new features.
- Status colors stay semantic: Confirmed / Unclear / Missing / Added — do not recolor arbitrarily.
- Paper surfaces stay cream/off-white; do not make the whole app light mode unless tasked.

## Typography
- Display / titles: existing typewriter or stencil-like headline style already on landing/review (do not swap for Inter/Roboto globally).
- Body/UI: existing system or bundled font — **no new Google Fonts CDN** (project rule: zero external font CDNs).
- Keep hierarchy: page title → section label → card title → meta → actions.

## Motion
- Rain canvas is atmospheric chrome, not content.
- Respect `prefers-reduced-motion`: pause/stop continuous rain and non-essential animation.
- New features: prefer instant UI or short fades; no celebratory confetti or random parallax.

## Chrome already in product (reuse, don’t reinvent)
- Top nav: logo + text links + primary orange button
- `Pause rain` control
- Status chips row
- Dark panel cards with rounded corners
- Light source-paper block
- Orange primary buttons; ghost/secondary outline buttons on dark

## When adding a feature
1. Search existing CSS/variables/components first.
2. Extend tokens — do not hardcode one-off hex in a single component unless matching an existing token.
3. New screens must look like they belong on the same detective desk as `#/review` and `#/new`.

## Anti-patterns (reject in review)
- Rainbow badges, glassmorphism stacks, 3+ card shadows
- Inconsistent border-radius on the same hierarchy level
- Mixing pure white panels with cream paper without reason
- Placing primary orange on every secondary control
