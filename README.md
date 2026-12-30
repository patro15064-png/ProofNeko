<div align="center">

<img src="public/images/favicon.svg" alt="ProofNeko detective cat logo" width="96" height="96" />

# ProofNeko

### **No proof, no “Confirmed”.**

**AI proposes, code verifies quotes, human decides.** Turn messy client messages, emails, PDFs, Word docs, photos, and voice notes into a quote-verified project brief — before you guess and build the wrong thing.

**Live App:** [https://proofneko.patro15064.workers.dev](https://proofneko.patro15064.workers.dev) · **60s Demo:** [Run 60s demo](https://proofneko.patro15064.workers.dev/?demo=1#/new) · **Repo:** [patro15064-png/ProofNeko](https://github.com/patro15064-png/ProofNeko)

**Built by Team New Horizon** — Suraj Patro (Lead & Build) · Gowtham Varanasi (Planning)

---

[Why ProofNeko](#-the-problem) · [Visual Tour](#-visual-tour) · [Every Feature](#-every-feature-in-detail) · [Architecture](#%EF%B8%8F-architecture) · [How It Works for Judges](#-try-it-in-60-seconds-judge-guide) · [How It Came to Success](#-how-it-came-to-success) · [Verification](#-verified-quality--security-gates) · [Local Dev](#-local-development)

<br />

<img src="docs/screenshots/01-landing.png" alt="ProofNeko noir detective landing page with live sample evidence card and Run 60s demo CTA" width="100%" />

</div>

---

## 🎯 The Problem

Every freelancer, agency, and independent builder knows this message:

> *"Hey! Build us a modern website soon — make it pop, maybe a blog too. Oh and actually skip the booking thing we mentioned earlier."*

Guessing what the client meant causes **unpaid rework, blown timelines, and scope disputes**. Most AI brief tools make it worse: they hallucinate requirements, silently turn vague wishes into "confirmed" facts, and leak private client messages to servers or accounts nobody asked for.

### Our Rule: **AI proposes. Code checks the quote. You decide.**

ProofNeko enforces one unbreakable invariant — **on both the Cloudflare Worker AND again in your browser** (`src/shared/verify.ts`):

| Label | Meaning | Verified by code? |
| :--- | :--- | :--- |
| **`✓ Confirmed`** | Explicitly stated in the request with a **non-empty verbatim substring quote** (after CRLF/CR → LF and Unicode NFC normalization), free of vague/optional words, contradictions, or prompt-injection text. | **Yes — server + client** |
| **`? Unclear`** | Mentioned, but vague (*"modern"*, *"asap"*), optional (*"maybe"*), contradicted elsewhere, instruction-like, or **downgraded** because an AI quote did not match verbatim. | **Yes — explicit reason** |
| **`✕ Missing`** | A critical decision the request never addresses (domain-tailored across 8 project types). | **Yes** |
| **`＋ Added`** | Supplied by you or via a client reply. **Human edits can never create `Confirmed`.** | **Yes — always separated** |

> *Honest disclaimer:* Quote verification proves that the quoted words appear verbatim in the source text — not that they were understood correctly, and not a legal signature or contract.

---

## 📸 Visual Tour

All screenshots below were captured directly from the live production deployment at [`proofneko.patro15064.workers.dev`](https://proofneko.patro15064.workers.dev) using synthetic demo data.

### Follow the Red String — Interactive Proof Board
<img src="docs/screenshots/02-detective-board.png" alt="ProofNeko interactive red-string detective board linking highlighted words to Confirmed, Unclear, and Missing evidence cards" width="100%" />

<table>
  <tr>
    <td width="50%" valign="top">
      <strong>1. Multi-Modal Intake + Live Pre-Flight Scan</strong><br /><br />
      <img src="docs/screenshots/03-intake-preflight.png" alt="Open a new case intake page showing file upload, camera, dictate, read text, demo presets, and live pre-flight hints" width="100%" /><br />
      <sub>Upload <code>.pdf</code>, <code>.docx</code>, <code>.eml</code>, <code>.rtf</code>, <code>.csv</code>, <code>.md</code>, photos, or audio — plus live local detection of vague words, multiple dates, and contradictions while you type.</sub>
    </td>
    <td width="50%" valign="top">
      <strong>2. Proof-Checked Review + Cost of Guessing</strong><br /><br />
      <img src="docs/screenshots/04-review-brief.png" alt="Review screen showing Not ready to start verdict, status chips, Proof check audit line, Scope settled meter, and Cost of Guessing panel" width="100%" /><br />
      <sub>Readiness verdict, separate <code>Confirmed</code>/<code>Added</code>/<code>Unclear</code>/<code>Missing</code> chips, always-visible <strong>Proof check</strong> audit line, and risk-ranked gaps to resolve first.</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <strong>3. Quote-Verified Scope-Creep Detector</strong><br /><br />
      <img src="docs/screenshots/05-scope-creep.png" alt="Compare tab showing source paper highlights and Scope-creep detector flagging Dropped checkout with verbatim quote" width="100%" /><br />
      <sub>Paste a follow-up client message to detect <strong>New</strong>, <strong>Changed</strong>, and <strong>Dropped</strong> items — each tied to a verbatim quote and clickable back to the brief or open questions.</sub>
    </td>
    <td width="50%" valign="top">
      <strong>4. Draft Boundary Message (Copy & Download)</strong><br /><br />
      <img src="docs/screenshots/06-boundary-modal.png" alt="Draft boundary modal with Casual, Firm, Formal tones and Plain, WhatsApp, Email formats using only verified quotes" width="100%" /><br />
      <sub>Deterministic boundary pack with <strong>Casual / Firm / Formal</strong> tone and <strong>Plain / WhatsApp / Email</strong> formatting — never invents a Confirmed quote.</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <strong>5. Honest Scope Certificate Export</strong><br /><br />
      <img src="docs/screenshots/07-scope-certificate.png" alt="Scope Certificate modal separating Confirmed, Unclear, and Missing sections with proof stats and Download .md / Print view actions" width="100%" /><br />
      <sub>Clean Markdown download + print-friendly stylesheet (hides rain & chrome) separating <code>Confirmed</code>, <code>Unclear</code>, and <code>Missing</code> with proof stats and disclaimer.</sub>
    </td>
    <td width="50%" valign="top">
      <strong>6. Responsive 360px Mobile Noir UI</strong><br /><br />
      <p align="center"><img src="docs/screenshots/08-mobile-360.png" alt="ProofNeko Review screen at 360px mobile width with zero horizontal overflow" width="52%" /></p>
      <sub>Zero horizontal overflow at <code>360px</code>, <code>≥ 44px</code> primary touch targets, visible keyboard focus rings, and <code>prefers-reduced-motion</code> rain pausing.</sub>
    </td>
  </tr>
</table>

---

## ✨ Every Feature in Detail

### 📥 1. Multi-Modal, Real-World Intake (`#/new`)
- **Paste any format:** WhatsApp/Slack/Discord chat threads, emails, Upwork/Fiverr/Reddit posts, or spoken voice-note transcripts.
- **Zero-CDN local file parsers (`src/client/ui/upload.ts`):**
  - **PDF (`.pdf`)** — lazy-loaded bundled `pdfjs-dist` (up to 50 pages; rejects empty/scanned PDFs cleanly without wiping your draft).
  - **Word (`.docx`)** — lazy-loaded bundled `mammoth` (paragraphs & tables).
  - **Email (`.eml`)** — zero-dependency RFC 2822 / MIME decoder supporting folded headers, quoted-printable, Q/B-encoded `Subject:` headers, and `multipart/alternative` (prefers `text/plain`, strips HTML fallback).
  - **Rich Text (`.rtf`)** — zero-dependency parser skipping metadata groups (`fonttbl`, `colortbl`, `stylesheet`, `info`), decoding `\par`/`\line`/`\tab`/`\'xx`, and preserving escaped `\$`, `\%`, `\&`, `\#`, `\_`, `\-`.
  - **Plain & structured text** — `.txt`, `.md`, `.csv`, `.tsv`, `.json`, `.log` (rejects corrupt binary files instead of dumping garbage).
- **📷 Camera & Photo OCR (`POST /api/ocr`)** — live camera capture modal or photo upload transcribed via Cloudflare Workers AI vision (`@cf/meta/llama-4-scout-17b-16e-instruct`).
- **🎤 Voice Dictation & Audio Upload (`POST /api/transcribe`)** — browser `SpeechRecognition` with live interim preview, automatic `MediaRecorder` + Web Audio meter + Workers AI Whisper (`@cf/openai/whisper`) fallback, and `.wav`/`.mp3`/`.m4a`/`.ogg`/`.webm` upload playback + transcription button.
- **🔊 Voice Read-Aloud** — `speechSynthesis` playback for intake text, brief cards, and questions.
- **4 One-Click Scenario Presets** — *Messy WhatsApp*, *Contradictions*, *Prompt injection*, and *Physical build*.
- **Live Local Pre-Flight Strip** — instant client-side scan while you type flagging vague words, multiple dates, contradictions, and instruction-like prompt injections.
- **Thread-Aware Intake & Smart Titles** — detects chat threads (`[10:02 am] Client: ...`), keeps the full original paste as the source of truth for quote verification and source-paper highlights, strips timestamps/speakers/email headers/CSV header rows/injections when deriving an editable title (never titles a case `"Hi"`).
- **8 Domain Classifiers (+ `Auto`)** — `Website`, `App`, `Design`, `Software`, `Media`, `Physical`, `Event`, and `General` (plus non-tech creative/how-to requests), rejecting short (`< 20` chars), over-limit (`> 8,000` chars), non-English (including Latin-script Spanish/French/German/Portuguese stopwords), and non-project prose.

### 🔍 2. Dual-Verified Analysis Engine
- **Built-in Workers AI default** (`@cf/meta/llama-4-scout-17b-16e-instruct` via `env.AI`) so anyone opening the live app gets real AI analysis without needing their own API key.
- **Optional Groq primary provider** (`openai/gpt-oss-20b`) automatically takes priority when `GROQ_API_KEY` is configured on the Worker.
- **Deterministic Rules fallback** (`src/shared/rules.ts`) runs locally when offline, in demo mode (when `ALLOW_DEMO_MODE` is unset), or when AI is unavailable — keeping the entire app useful with zero vendor lock-in.
- **Shared Quote Verifier** (`src/shared/verify.ts`) runs both server-side and browser-side:
  - Normalizes CRLF/CR → LF and Unicode NFC.
  - Rejects empty, non-substring, vague, optional, contradicted, or prompt-injection quotes.
  - Tracks stem-aware dynamic contradictions (e.g., `newsletter`/`newsletters`, `comments`/`comment`, `livestreaming`, `catering`, `analytics`, `shipping`, `subscriptions`) without false positives on `no fees`/`no errors`/`no limits`.
  - Computes exact **`proofStats`** (`verified` vs `downgraded`).

### 📋 3. Five-Tab Review Workspace (`#/review`)
- **Persistent Proof Header:** editable title (2-line ellipsis + tooltip), **Readiness verdict** (`Not ready to start` / `Needs clarification` / `Ready to confirm`), separate status chips (`Confirmed`, `Added`, `Unclear`, `Missing`), domain + engine badges, always-visible **Proof check** audit line, and **Scope settled** meter.
- **Rework Prevented Scorecard (`Cost of Guessing`):** deterministic breakdown (`Confirmed`, `Unclear`, `Missing`, `High-risk open`) highlighting how many silent guesses and likely rework items were caught before starting.
- **Highlighted Source Paper + Proof Heat Legend:** source paper legend (`Green = Confirmed quote`, `Amber = Unclear term`) where clicking or keyboard-activating any highlight resets filters and jumps directly to its Brief card.
- **Brief tab & Assumption Ledger:** status filter pills (`All`, `Open`, `Confirmed`, `Unclear`, `Missing`, `Added`), card `Why this label`, inline **`Answer it myself`** editor (`Save answer`, `Cancel`, `Ctrl/Cmd+Enter`) storing manual fills as editable/removable **Assumptions** badged **`Assumption — not in source`** (never promoted to `Confirmed`, and kept strictly separate from `Confirmed` in Boundary Pack and Scope Certificate), plus `Add to questions`, `Edit`, `Delete`.
- **Checklist tab:** tracks agreed scope items interactively.
- **Questions tab:** prioritized client questions formatted for **`Plain`**, **`WhatsApp`**, or **`Email`**, copy button, and **`Draft boundary`** entry point.
- **Client tab & Client Reply Proof Diff (`Verify reply`):** shareable client link generator (warns clearly *"cannot be revoked"*, contact info masked), **Client reply link import** (*"Client reply, not identity verified"*), and deterministic **`Verify reply`** proof diff persisted in `pn2` showing **Newly supported** (never auto-promoted without `verify.ts` checks), **Still open**, and **Contradicts prior Confirmed** (side-by-side prior + reply quotes), plus optional AI reply extraction.
- **Compare tab:** before/after change tracking plus the **Scope-Creep Detector** (`POST /api/diff` + local `detectScopeCreepWithRules`) flagging **`New`**, **`Changed`**, and **`Dropped`** items with verbatim quotes, `Add to brief`, `Add to questions`, and **`Draft boundary`**.

### 🛡️ 4. Exports, Sharing, Scope Freeze & Safety
- **Draft Boundary Modal** (from `Questions` & `Compare` tabs only): `Casual` / `Firm` / `Formal` × `Plain` / `WhatsApp` / `Email`, includes in-scope Confirmed quotes, separate **Assumptions (not in client source)**, flagged scope changes, out-of-scope items, max 5 open questions, `Copy`, `Download .txt`.
- **Scope Certificate** (`Export scope certificate`): Markdown download + print-friendly modal view (hides rain, chrome, and page backdrop under `@media print`) strictly separating `Confirmed`, `Assumptions (not in source)`, `Unclear`, and `Missing`, plus scope freeze/approval timestamp and honest disclaimer.
- **Download Send Pack (`Download send pack`):** one-click combined Markdown export (`send-pack.md`) containing the Scope Certificate, Open Questions, and current Boundary Message (using only real verified quotes, never invoking any send API).
- **Read-Only Masked Share Link (`Share read-only link`):** copies a same-origin `#/share/...` URL with emails/phones masked and without raw sensitive dumps; renders a strictly read-only brief view that never overwrites the viewer's `localStorage` cases.
- **Scope Freeze on Mark Approved:** clicking **Mark approved** records a freeze timestamp on the case and automatically creates an immutable **Scope freeze** snapshot (using the 10-snapshot cap logic), echoed in certificates and send packs (`Scope frozen at {time}; timestamped record, not a legal signature`) while preserving the frozen snapshot across later edits.
- **Local Per-Case Snapshots** (max 10 per case, drops oldest with toast notice): manual Save/Restore/Delete plus **auto-snapshots before Re-analyse, accepting a client reply, or Mark approved**.
- **Case Management (`#/cases`)**: list, open, delete with Undo, Delete all, and explicit quota/cap errors (`200` cases / `2 MB` in `localStorage` key `pn2` — never silent corruption).
- **Controlled Demo Mode & Honest Bot-Check Banner**: `?demo=1` / `localStorage.pn_demo="1"` skips the widget cleanly (and calls `/api/health`'s `demoModeEnabled` flag to avoid guaranteed `403` console errors). Outside demo mode, failed verification shows a persistent, dismissible **`AI locked — complete verification for quote-verified analysis`** banner with the Turnstile widget and **Retry verification & re-analyse**.
- **Edge-Case Recovery**: empty `#/review` guide (`My cases` + `New case`), friendly `#/404` page, empty-source Re-analyse guard, and same-tab `localStorage.clear()` state reset.

### 🔒 5. Security & Privacy by Design
- **Browser-local storage only** (`localStorage` key `pn2`). No accounts, no OAuth, no cloud DB, no analytics, no payments.
- **Contact masking before sending** (`src/shared/mask.ts`): masks emails and phone numbers while preserving ISO dates (`2026-12-28`).
- **Zero user-text logging** in Worker logs (only structured event metadata: status, counts, provider).
- **Strict CSP** (`public/_headers`): no `unsafe-inline` or `unsafe-eval` scripts; bundled local fonts (`Special Elite`, `Courier Prime`) — **zero external font/CDN requests**.
- **API Hardening**: same-origin `POST` check, JSON-only validation, streaming `32 KB` body cap, Zod schema validation on every boundary, Cloudflare Turnstile server-side `siteverify` (with hostname check + 5s timeout), Workers Rate Limiting binding (`20 req/60s`, fail-closed `503`), prompt delimiters + instruction-like sentence guards, and safe DOM rendering via a single escaping helper.

---

## 🏗️ Architecture

```mermaid
flowchart LR
  subgraph Browser["Browser (Vite + Vanilla TypeScript)"]
    U["Intake (#/new)\nPDF · DOCX · EML · RTF · CSV · Photo · Audio"]
    M["mask.ts\nMask emails/phones\n(preserve ISO dates)"]
    R["rules.ts\nOffline fallback · Titles\nThread intake · Boundary Pack\nScope Certificate"]
    VC["verify.ts\nDefence-in-depth\nquote verification"]
    LS[("localStorage (pn2)\n≤ 200 cases / 2 MB\n≤ 10 snapshots/case")]
  end

  subgraph Edge["Cloudflare Worker (src/worker/*)"]
    G["Security Gate\nOrigin · 32 KB Cap · Zod\nTurnstile · Rate Limit 20/60s"]
    AI["Workers AI (default)\nllama-4-scout-17b + whisper\n(optional Groq primary)"]
    VS["verify.ts\nServer-side proof check\n+ proofStats"]
  end

  U --> M
  U --> R
  M --> G
  G --> AI
  AI --> VS
  VS --> VC
  R --> VC
  VC --> LS
```

### API Endpoints
| Endpoint | Purpose | Protection |
| :--- | :--- | :--- |
| `GET /api/health` | Status, Turnstile site key, active `aiMode`, `demoModeEnabled` | Public read-only |
| `POST /api/analyze` | Propose proof-checked brief points + `proofStats` | Origin + Zod + 32 KB + Turnstile + Rate limit |
| `POST /api/reply` | Extract quote-verified answers from pasted client reply | Origin + Zod + 32 KB + Turnstile + Rate limit |
| `POST /api/diff` | Quote-verified scope-creep detector (`new`/`changed`/`dropped`) | Origin + Zod + 32 KB + Turnstile + Rate limit |
| `POST /api/ocr` | Extract text from camera/uploaded image via Workers AI vision | Origin + Zod + Turnstile + Rate limit |
| `POST /api/transcribe` | Transcribe voice audio via Workers AI Whisper | Origin + Zod + Turnstile + Rate limit |

---

## 🧭 Try It in 60 Seconds (Judge Guide)

1. **Cold start (no bot widget):** Open [`https://proofneko.patro15064.workers.dev`](https://proofneko.patro15064.workers.dev) and click **`Run 60s demo`** (or jump straight to [`?demo=1#/new`](https://proofneko.patro15064.workers.dev/?demo=1#/new)).
2. **Inspect intake:** Note the live **pre-flight risk strip**, smart chat title (not `"Hi"`), and real local analysis (production leaves `ALLOW_DEMO_MODE` unset to protect AI quota, so demo mode runs deterministic `Rules only` transparently with **zero faked AI outputs**).
3. **Inspect Review:** Check the **`Proof check`** audit line, **`Cost of Guessing`**, green verbatim **`Confirmed`** quote linked to the source paper, **`Compare` → Scope-creep detector**, **`Questions` → `Draft boundary`**, and **`Export scope certificate`**.
4. **Test live Workers AI:** Open [`?demo=0#/new`](https://proofneko.patro15064.workers.dev/?demo=0#/new), paste any real client brief, tick consent, complete the Cloudflare Turnstile widget, and click **`Analyse request`** for live quote-verified Cloudflare Workers AI analysis.
5. **Verify invariants:** Load the **`Prompt injection`** preset — instruction-like text is **never** marked `Confirmed`. Open **`#/sample`** offline with zero API calls.

---

## 🚀 How It Came to Success

ProofNeko wasn't built in one prompt and left untested — it was hardened through **strict zero-hallucination engineering rules** (`AGENTS.md`), security audits, and **500 real-world test cases** until every single batch hit `100%`:

1. **Phases 0–5 (Foundation & Security):** Ported `design/source.html` cleanly into Vite + TypeScript (preserving the noir detective aesthetic and bundled fonts), built the shared proof core (`verify.ts`, `mask.ts`, `rules.ts`), wired Cloudflare Worker + Zod + Turnstile + rate limiting, fixed all 2 Medium and 6 Low security audit findings, and passed Gitleaks + `npm audit`.
2. **Phase 6 (Live AI, Multi-Modal & Standouts):** Deployed to Cloudflare Workers with built-in Workers AI (`llama-4-scout-17b-16e-instruct` + `whisper`), camera OCR, voice dictation fallback, read-aloud, Scope-Creep Detector (`POST /api/diff`), Readiness verdict, `proofStats`, inline `Answer it myself`, and channel formatting.
3. **Skills Pack Phases 0–9 (Product Completeness):** Added demo mode + persistent `AI locked` banner (A2), smart chat titles (A1), always-visible proof audit line (A3), thread-aware intake (B5), edge-case & 200-case/2 MB storage hardening (A7), `Draft boundary` modal (B1), local snapshots with auto-save (B2), `Scope Certificate` export & print CSS (B3), 60s demo path (B6), mobile `360px` & a11y polish (A4+A8).
4. **500-Example Real-World Hardening (`ab62499`, `da1a416`):**
   - **Rounds 1–3 (150 examples):** Fixed web-question leaks into `Design`, plural/singular dynamic contradictions, `Event` vs `Design`/`Media` hijacks, `train`/`deck` regex homonyms, and `skip` verb collisions in scope-creep matching.
   - **Batches 4–10 (350 real Chromium browser cases across `.eml`, multi-page `.pdf`, `.docx` tables, `.rtf`, `.csv`, `.tsv`, `.json`, `.md`, `.log`, `.bin`, `.wav`, voice notes & internet gigs):**
     - Added real `.eml` MIME/QP/multipart parser (previously raw email headers caused chat-thread intake to drop the entire email body!).
     - Added real `.rtf` parser preserving escaped `\$`, `\%`, `\&`, `\#`, `\_`, `\-`.
     - Added CSV header-row skipping, non-English Latin stopword rejection (Spanish/French/German/Portuguese), `on-site`/`off-site` & `site study` guards, web-hosting disambiguation (stopped *"hosting a dinner"* becoming `Website`!), `n8n`/`Zapier`/`WooCommerce webhook` detection, plural `videos`/`reels`/`films`/`tiktoks`, and `page` stopword fix caught during live screenshot inspection!
     - **Progression:** Batch 4 (`43→50/50`) → Batch 5 (`44→50/50`) → Batch 6 (`42→50/50`) → Batch 7 (`45→50/50`) → Batch 8 (`45→50/50`) → Batch 9 (`49→50/50`) → **Batch 10 (completely fresh unseen 50): `50/50` first try, `0` failures, `0` page errors.**

---

## ✅ Verified Quality & Security Gates

| Check | Result |
| :--- | :--- |
| TypeScript (`tsc --noEmit` & `tsconfig.worker.json`) | **Exit `0`** |
| Unit tests (`vitest run`) | **90 / 90 passed** (5 files: `mask`, `verify`, `rules`, `schema`, `worker`) |
| Playwright E2E (`npm run test:e2e`, local `wrangler dev`) | **21 / 21 passed** (covering core flows, A1–A8, B1–B6, F1–F7, and `360px` responsiveness) |
| Multi-format real-browser suite (Batches 4–10) | **350 / 350 passed** (`50/50` first try on unseen Batch 10) |
| Production build (`vite build`) | **Clean** (zero errors, lazy-loaded PDF/DOCX chunks) |
| Secret scan (`gitleaks detect`) | **0 leaks found** (25 commits scanned) |
| Dependency audit (`npm audit --audit-level=high`) | **0 vulnerabilities** |
| Live API enforcement (`/api/analyze`, `/api/reply`, `/api/diff` without Turnstile) | **All `403`** |
| Live `env.AI` Workers AI inference (remote Wrangler probe) | **Verified** (`/api/analyze` & `/api/diff` quote-verified `200 OK`) |
| Live browser smoke (`consoleErrors` / `pageErrors` / `360px` overflow) | **`[]` / `[]` / `0px`** |

> **Honest verification note:** Production leaves `ALLOW_DEMO_MODE` unset to protect Workers AI quota from bots, so `?demo=1` uses local deterministic `Rules only`. Audio `.wav` uploads were verified end-to-end for player UI and the `Transcribe audio` button; live Whisper (`POST /api/transcribe`) and OCR (`POST /api/ocr`) inference are Turnstile-gated in production and covered via mocked Workers AI unit tests.

---

## 💻 Local Development

```bash
# 1. Install pinned dependencies
npm install

# 2. Run typechecks & unit tests
npm run typecheck
npx tsc -p tsconfig.worker.json --noEmit
npm run test:unit

# 3. Build client bundle
npm run build

# 4. Run full local Worker + app
npm run worker:dev

# 5. Run Playwright E2E suite against local wrangler dev
npm run test:e2e

# 6. Verify Worker bundle & deploy to Cloudflare Workers
npm run worker:dry-run
npx wrangler deploy
```

### Repository Layout
```text
ProofNeko/
├── src/
│   ├── shared/        # Pure shared core: schema, mask, verify, rules
│   ├── worker/        # Cloudflare Worker: index, analyze, reply, diff, security, prompts
│   └── client/        # Vanilla TS + Vite UI: routes, landing, rain, api, upload, storage, turnstile
├── public/            # Bundled fonts (WOFF2), rain textures, logo SVG, strict _headers
├── tests/             # Vitest unit tests, 25 request fixtures, Playwright E2E, QA scripts
├── docs/              # PRD, DECISIONS, PROGRESS, SUBMISSION, live screenshots
├── design/            # Untouched visual source of truth (design/source.html)
└── AGENTS.md          # Strict zero-hallucination engineering rules
```

---

## 📚 Documentation & Credits

- **[Live App](https://proofneko.patro15064.workers.dev)** · **[60s Demo](https://proofneko.patro15064.workers.dev/?demo=1#/new)**
- **[Submission Summary](docs/SUBMISSION.md)**
- **[Product Requirements (PRD)](docs/PRD.md)**
- **[Progress & Verification Log](docs/PROGRESS.md)**
- **[Engineering Decisions](docs/DECISIONS.md)**
- **[Third-Party Notices](THIRD_PARTY_NOTICES.md)**

### Non-Goals
No user accounts · No cloud database or sync · Not a legal contract, e-sign, invoicing, or payment tool · No third-party email/WhatsApp send APIs.
