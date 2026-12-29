---
name: proofneko-ui-layout
description: Ordered frontend layout rules for ProofNeko — information hierarchy, spacing, density, where new UI goes. Use when adding panels, tabs, modals, or feature entry points to avoid clutter.
---

# Ordered UI layout (anti-clutter)

Load **proofneko-theme** and **proofneko-core**.

## Layout philosophy
**Case file, not control center.** One primary task per view. Secondary actions are progressive disclosure (tabs, modals, menus) — not a wall of buttons.

## Standard Review hierarchy (top → bottom)
1. Nav
2. Editable title
3. Status / verdict chips + engine badge
4. Short readiness sentence + scope meter
5. Cost of Guessing (or compact summary)
6. Source paper (original request)
7. Workspace tabs: Brief | Checklist | Questions | Client | Compare
8. Tab body
9. Export / global actions row (Read, Export, Mark approved, Re-analyse)

**Do not** insert a new permanent top-level section above the title or between chips and source without a strong reason. Prefer:
- A **tab**
- A **button in an existing tab**
- A **modal** launched from a clear entry point
- A **banner** only for system state (e.g. AI locked)

## New feature placement map

| Feature type | Place it here |
|--------------|----------------|
| Analysis insight | Cost of Guessing area or Brief cards |
| Send-to-client text | Questions or Client tab; modal OK |
| Diff / scope creep | Compare tab only |
| History / snapshots | Review header actions or a small menu — not a new primary tab unless necessary |
| Export formats | Existing export row |
| Demo / onboarding | Landing or one-shot overlay — not permanent Review chrome |
| Errors / verification | Dismissible banner under chips |

## Spacing & density
- Consistent vertical rhythm (use existing gap scale; typically 8/12/16/24px equivalents).
- Cards: same padding as existing Brief cards.
- Prefer **one primary CTA** per region; secondary as outline/ghost.
- Mobile (360px): single column; chips wrap; no horizontal page scroll; targets ≥ 44px for primary actions.

## Modals
- Centered, dark panel or paper style matching existing modals (camera, etc.).
- Title, body, footer actions (Cancel left/secondary, primary right).
- Esc and backdrop close if that pattern already exists.
- Do not stack modals.

## Forms (`#/new`)
- Keep order: media actions → paste area → presets → risk strip → project type → consent → primary Analyse / Manual.
- New intake controls join **media actions** or **below textarea**, not scattered.

## Component reuse checklist (before inventing UI)
1. Existing button styles (primary orange / secondary)
2. Existing chip styles
3. Existing dark panel container
4. Existing paper block
5. Existing tab pattern
6. Existing toast pattern

If none fit, extend the smallest existing pattern — do not create a parallel design system.

## Clutter tests (must pass)
- [ ] Can a new user find Analyse / main CTA in &lt; 3 seconds?
- [ ] Is there only one orange primary in the focal region?
- [ ] Does the new UI sit in the placement map above?
- [ ] At 360px width, no horizontal overflow?
- [ ] Reduced-motion: no mandatory continuous animation for the feature?
