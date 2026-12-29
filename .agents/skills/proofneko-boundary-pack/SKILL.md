---
name: proofneko-boundary-pack
description: Build Change Order / boundary message from Questions or Compare — copy and download text only.
---

# Boundary pack (Change Order text)

Load **proofneko-core**.

## Goal
Freelancer can send a scope boundary message. No billing, no e-sign, no send API.

## Entry points
- Questions tab: **Draft boundary**
- Compare tab / New·Changed·Dropped cards: **Draft boundary**

## Modal
- Tone: Casual | Firm | Formal
- Channel: Plain | WhatsApp | Email (subject line for Email)
- Body includes:
  1. Short intro matching tone
  2. In scope — Confirmed items **with quotes when present**
  3. Changes/new from Compare when present (quotes when present)
  4. Out of scope / needs separate agreement for unconfirmed
  5. Open questions (max 5)
  6. Closing matching tone
- Actions: **Copy**, **Download .txt**, Close

## Rules
- Prefer **deterministic templates** (works offline / Rules-only)
- **Never invent** Confirmed quotes — only case data

## Forbidden
- Pricing, Stripe, invoices, e-sign, email/WhatsApp APIs

## Acceptance
- Case with Confirmed + questions → copyable text includes at least one real quote
- Works on Rules-only
- Tone/channel toggles change output
