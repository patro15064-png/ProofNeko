# ProofNeko — Submission

**Tagline:** *No proof, no “Confirmed”.*  
**Live URL:** https://proofneko.patro15064.workers.dev  
**Repository:** https://github.com/patro15064-png/ProofNeko  
**Team:** Team New Horizon (Suraj Patro)

## Problem
Freelancers and small agencies routinely receive messy, vague client messages (e.g., *"Build a modern website soon, make it pop!"*, mixed WhatsApp threads, contradictions, or mid-project scope changes). Guessing what the client meant creates unpaid rework, missed expectations, and scope disputes.

## Solution
**AI proposes. Code checks the quote. You decide.**

ProofNeko turns any client message, email, PDF, Word doc, screenshot/camera photo, or voice recording into a proof-checked project brief:
1. **Confirmed** points must carry a non-empty **verbatim substring quote** from the original normalized source text (CRLF/CR → LF, Unicode NFC), free of vague/optional terms, contradictions, or instruction-like text.
2. Any point that fails quote verification is **automatically downgraded to Unclear** with an explicit reason (`src/shared/verify.ts` runs both server-side and browser-side).
3. **Human edits never create Confirmed** — user-entered answers and edits are labeled `Added`, never `Confirmed`.
4. **Scope-creep detector** (`Compare` tab + `POST /api/diff`) checks follow-up messages for `New`, `Changed`, and `Dropped` requests, each backed by a verbatim quote.
5. **Draft boundary & Scope Certificate** generate deterministic, copy/download/print scope documents strictly from verified case data — never inventing quotes.
6. **Local snapshots** save up to 10 restore points per case (and auto-snapshot before Re-analyse or accepting a client reply).

## Storage & Privacy
- **Browser-local only:** Cases and snapshots stay in `localStorage` under key `pn2` (capped at 200 cases / 2 MB). Deleting a case or clicking **Delete all** removes it locally.
- **No accounts, no cloud database, no analytics, no external font CDNs.**
- **Contact masking:** Emails and phone numbers are masked in the browser before AI calls and client link payloads (while preserving ISO dates like `2026-12-28`).
- **Zero user-text logging:** Worker logs contain only structured event metadata (status, counts, provider), never request text, reply text, photos, or audio.
- **Strict CSP:** No `unsafe-inline` or `unsafe-eval` scripts; same-origin JSON-only POST checks; 32 KB body cap; Zod schema validation; rate limiting (`20 req/60s`).

## AI vs Deterministic Code
| Layer | Component | Responsibility |
| --- | --- | --- |
| AI (default, built-in) | Cloudflare Workers AI (`@cf/meta/llama-4-scout-17b-16e-instruct`, `@cf/openai/whisper`) | Proposes brief points, reply matches, scope-creep diffs, OCR text, and voice transcription |
| AI (optional primary) | Groq (`openai/gpt-oss-20b`) | Runs first when `GROQ_API_KEY` is configured on the Worker |
| Deterministic proof | `src/shared/verify.ts` | Enforces *“No proof, no Confirmed”*, normalizes text, rejects vague/contradicted/injection quotes, counts `proofStats` |
| Deterministic rules | `src/shared/rules.ts` | Offline/fallback brief analysis, thread intake, smart case titles, readiness verdict, pre-flight hints, boundary pack, scope certificate |
| Deterministic masking | `src/shared/mask.ts` | Masks emails/phones without mangling ISO dates |

## How to Demo (with & without Turnstile)
- **Fast 60-second demo (no bot widget):** Click **Run 60s demo** on the landing page (or open `https://proofneko.patro15064.workers.dev/?demo=1#/new`). This enables demo mode (`pn_demo=1`), loads the *Messy WhatsApp* preset, runs real analysis (Workers AI when the server sets `ALLOW_DEMO_MODE=true`; deterministic Rules-only on production when `ALLOW_DEMO_MODE` is unset), and opens Review with temporary demo callouts. **No AI outputs are ever faked.**
- **Production with Turnstile (default):** Open `https://proofneko.patro15064.workers.dev/?demo=0#/new`, paste a request, tick consent, complete the Cloudflare Turnstile widget, and click **Analyse request** for live quote-verified Cloudflare Workers AI analysis.
- **Verification honesty:** If Turnstile is not completed outside demo mode, Review displays a persistent, dismissible **`AI locked — complete verification for quote-verified analysis`** banner with the widget and a **Retry verification & re-analyse** button.

## Non-Goals (Out of Scope)
- No user accounts, login, cloud sync, or team collaboration server
- Not a legal contract generator, e-signature service, invoicing tool, or payment processor
- No third-party WhatsApp/Slack/Gmail OAuth send integrations
