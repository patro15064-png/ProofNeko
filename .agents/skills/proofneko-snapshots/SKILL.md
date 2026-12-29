---
name: proofneko-snapshots
description: Local per-case snapshots (version history lite) in localStorage pn2.
---

# Local snapshots

Load **proofneko-core**.

## Goal
Restore points before re-analyse or accepting client replies. Still browser-only.

## Implement
1. Snapshot payload: source text, cards/brief, checklist, questions state, meta (title, project type, engine, proofStats), optional scopeChanges
2. UI on Review: Save snapshot, list (name + time), Restore, Delete snapshot
3. Default name: `Snapshot {local datetime}`
4. Auto-snapshot before: Re-analyse; before accepting client reply (if path exists)
5. Max **10** snapshots per case; drop oldest with notice
6. Respect 2 MB / 200 case caps; on write failure show error — do not corrupt `pn2`

## Forbidden
- Cloud sync, branching merges, binary blobs

## Acceptance
- Save → edit → Restore restores previous source/cards
- 11th snapshot drops oldest
- Auto-snapshot before Re-analyse
