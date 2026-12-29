---
name: proofneko-titles
description: Fix case title derivation from chat threads and presets. Use when titles show Hi, timestamps, or Client prefixes.
---

# Smart case titles

Load **proofneko-core**.

## Problem
Messy WhatsApp becomes title like `[10:02 am] Client: Hi`.

## Algorithm (after preset load or successful analyse)
1. Strip timestamps: `[10:02 am]`, `(10:02)`, similar
2. Strip speaker prefixes: `Client:`, `You:`, `Me:`
3. Prefer first **substantive** line: length ≥ 20, not only greetings (`hi`, `hello`, `hey`, `thanks`, `ok`, `okay`)
4. Fallback: `{ProjectType} brief` (e.g. `Website brief`)
5. Cap display ~80 chars; full string remains editable in Review

## Do not
- Change quote verification
- AI-generate poetic titles
- Force-rename all historical cases (optional cheap migration OK)

## Acceptance
- Messy WhatsApp title relates to bakery/website — not `Hi`
- Sample case title remains sensible
- User can still edit title
