---
name: proofneko-verify
description: Change or test quote verification, Confirmed/Unclear labeling, proofStats UI, or re-analyse proof audit. Use when touching verify.ts or proof display.
---

# Quote verification

Load **proofneko-core**.

## Rules
- Confirmed ⇔ non-empty quote is exact substring of normalized source
- Failures → Unclear + reason
- Edits must not promote to Confirmed
- Rules engine path still runs local quote checks

## UI
Always show on Review after analysis:
- AI path: `Proof check: {X} kept Confirmed · {Y} downgraded to Unclear`
- Rules path: `Proof check: rules engine · quotes still verified locally`
Update on Re-analyse. Use existing `proofStats` when present.

## Regression checks
- Sample case loads
- Confirmed cards: quote appears in source
- Prompt-injection preset: instruction-like text not Confirmed
- Re-analyse refreshes proof line numbers
