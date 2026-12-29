---
name: proofneko-thread-intake
description: Thread-aware WhatsApp/chat intake so analysis focuses on client substance while source paper keeps full paste.
---

# Thread-aware intake

Load **proofneko-core** and align titles with **proofneko-titles**.

## Implement
1. Detect chat lines roughly matching:
   - `[time] Name: message`
   - `Name: message`
2. Build `analysisText`:
   - Prefer concatenation of Client (or non-You) **substantive** lines
   - If none, use full paste
3. Keep **full original paste** as source of truth for:
   - Quote verification
   - Source paper highlights
4. Pre-flight risk strip may use full paste (preferred for vague words)
5. Title uses best substantive client line

## Acceptance
- Messy WhatsApp analysis emphasizes bakery/website/menu/contact
- Hi/Thanks are not the only Confirmed content
- Confirmed quotes still appear verbatim in full original
- Source paper shows full thread
