# ProofNeko Progress

## Plan (Phases 0–7)
- [x] Phase 0: Repository and guardrails
- [x] Phase 1: Port and fix frontend (Vite + TypeScript, 9 bug fixes, assets extracted, generated night-city image)
- [x] Phase 2: Proof core (`src/shared/` + unit tests + 22 fixtures)
- [x] Phase 3: Worker API and Groq AI (Zod, Turnstile, rate limit, rules fallback, honest copy F14)
- [x] Phase 4: Reply loop and links (F9, F10, F11 + E2E test)
- [x] Phase 5: Security gate (`security-gate` + `security-auditor` + all 2 medium / 6 low fixes)
- [x] Phase 6: Deploy and live QA (`https://proofneko.patro15064.workers.dev`)
- [x] Phase 7: Submission docs and final report (`docs/SUBMISSION.md` + 60s demo path)

## Phase 0: Repository and guardrails
- **Done:** Created public repo `https://github.com/patro15064-png/ProofNeko`, saved `docs/PRD.md`, copied `design/source.html` untouched, initialised Git (`main`) with GitHub no-reply email, added `.gitignore`, `.gitleaks.toml`, `AGENTS.md`, `README.md`, `docs/DECISIONS.md`, audited third-party skills + project skills, read-only subagents, safety hooks, installed Gitleaks 8.30.1.
- **Evidence:** All 8 hook test cases passed; Gitleaks scan clean; pushed to `origin/main` (`ac2ad72`).

## Phase 1: Port and fix frontend
- **Done:** Split into Vite 8.4.2 + TypeScript 7.0.2 (`index.html`, `src/client/*`), extracted 3 WOFF2 fonts + 2 rain drop textures to `public/`, generated `public/images/night-city.png` by code (no `docs/PHOTO_LICENSE.txt`). Fixed all 9 bugs from PRD Section 3 (upload button wrapping, ISO date masking, `#pause` non-overlapping through 1260px, separate Confirmed/Added counts, bundled lazy `pdfjs-dist` 6.5.438 + `mammoth` 1.13.1 with no CDN, Zod validation, "Client reply, not identity verified", `crypto.randomUUID()`, >=44px touch targets). Added `THIRD_PARTY_NOTICES.md`.
- **Evidence:** Before/after Playwright capture confirmed `before newOv: 24` -> `after newOv: 0` at 360px, zero overflow at 360/768/1440px, zero page errors. Visually verified `after-landing-1440.png`, `after-new-360.png`, `after-review-768.png`, `after-review-1440.png`. Fixed `#pause` overlapping tablet card at 768px by extending static `.pause-dock` breakpoint to `1260px`.

## Phase 2: Proof core
- **Done:** Built `src/shared/{schema,mask,verify,rules}.ts` with 22 request fixtures (`tests/fixtures/requests.ts`) covering clear, vague, contradictory, chat thread, injection, non-project, non-English, short, long, multi-project, Website/App/Design domains, ISO dates, PII masking, and XSS strings.
- **Evidence:** `npm.cmd run test:unit` -> 51/51 tests passing across 5 files (including `verify.test.ts` proving unmatched/hallucinated/vague/contradicted/injection quotes are never Confirmed).

## Phase 3: Worker API and Groq AI
- **Done:** Built `src/worker/{index,analyze,reply,security,prompts}.ts` + `wrangler.jsonc` + `public/_headers`. Uses Groq `openai/gpt-oss-20b` strict JSON schema, streaming 32 KB body cap, `MAX_COMPLETION_TOKENS = 1800`, 17s shared retry budget, Turnstile verification, Workers Rate Limiting binding (`20 req/60s`), zero user-text logging, rules fallback on client, and honest F14 copy.
- **Evidence:** Worker unit tests passed (`tests/unit/worker.test.ts`: 8/8). `tsc -p tsconfig.worker.json --noEmit` and `wrangler deploy --dry-run` (804.31 KiB / 130.06 KiB gzip) passed. **Real Groq key test is blocked** until Suraj sets `GROQ_API_KEY` via `wrangler secret put GROQ_API_KEY` (and enables Zero Data Retention in Groq console).

## Phase 4: Reply loop and links
- **Done:** Client link warnings ("cannot be revoked"), contact masking in client/reply payloads, tampered/expired link rejection, pasted reply text extraction with verbatim quote verification (unmatched quotes cannot be accepted), Compare before/after, timestamped approval cleared by edits ("a record, not a legal signature"), Text/Markdown/PDF export.
- **Evidence:** Playwright E2E `tests/e2e/proofneko.spec.ts` -> 7/7 tests passing (including mocked AI, rules fallback, reply quote rejection, approval reset, forged link, malformed storage, delete all, reduced motion).

## Phase 5: Security gate
- **Done:** Ran `npm.cmd audit --audit-level=high`, static pattern scan, Gitleaks, and read-only Security Auditor subagent. Fixed all 2 Medium and 6 Low findings:
  - Masked and `<OPEN_ITEMS>`-delimited `points` in `/api/reply` prompt + tightened `delimitData` tag stripping.
  - Mounted Turnstile widget on `#/review` and reset tokens after `/api/reply` and Re-analyse.
  - Escaped CSS selector IDs via `CSS.escape`.
  - Shared 17s Groq retry budget across attempts.
  - Added 5s timeout + hostname check on Turnstile `siteverify`.
  - Fail-closed 503 if `RATE_LIMITER` binding is missing outside dev mode.
  - Added `MAX_STORED_CASES = 200` and `MAX_STORED_RAW_BYTES = 2 MB` cap in `storage.ts` / `schema.ts`.
- **Evidence:** `npm.cmd audit --audit-level=high` -> `found 0 vulnerabilities`. Static scan found `Math.random` only in `rain.ts` visual animation. Typechecks, 51/51 unit tests, production build, `wrangler deploy --dry-run`, and Gitleaks re-verified clean after fixes.

## Phase 6: Deploy and live QA
- **Done:** Created Cloudflare Turnstile widget `"ProofNeko"` (`0x4AAAAAAHFjN8r3ACqfO053`) and uploaded `TURNSTILE_SECRET` to Cloudflare Worker secrets; fixed `wrangler.jsonc` `compatibility_date` (`2026-12-22`); added Cloudflare Workers AI (`env.AI`, `@cf/meta/llama-4-scout-17b-16e-instruct` + `@cf/openai/whisper`) as the default built-in base AI for all visitors (with `GROQ_API_KEY` optional as priority #1 and local `rules.ts` fallback); added `POST /api/transcribe` and automatic `MediaRecorder` + Web Audio live mic meter + Whisper fallback for `Dictate` (plus `interimResults` live preview and uploaded audio transcription); added `POST /api/ocr` + `📷 Camera` live capture modal and photo upload OCR via `@cf/meta/llama-4-scout-17b-16e-instruct` vision (and updated `Permissions-Policy` to `microphone=(self), camera=(self), geolocation=()`); added `🔊 Read text` / `🔊 Read brief` / `🔊 Read questions` voice read-aloud (`speechSynthesis`); expanded `ProjectType` / `ConcreteProjectType` (`Auto`, `Website`, `App`, `Design`, `Software`, `Media`, `Physical`, `Event`, `General`) and context-aware question & reply matching (including general how-to/art questions like `"how to draw a pig and horse"`); fixed CRLF/NFC source highlighting, `Compare` deleted-item tracking, `Client` reply approval & dismiss, binary/audio upload handling, WebGL resize, and `@media print`. Added standout product differentiators:
  - One-click scenario presets on `#/new` (`Messy WhatsApp`, `Contradictions`, `Prompt injection`, `Physical build`) + instant local **pre-flight risk strip** (vague words, dates, contradictions, instruction text).
  - Deterministic **Readiness verdict** (`Not ready to start` / `Needs clarification` / `Ready to confirm`) + **Code proof check audit** (`X verified · Y downgraded to Unclear` via `verifyPointsWithStats` and returned as `proofStats` by `POST /api/analyze`).
  - `Brief` tab **status filter pills** (`All`, `Open`, `Confirmed`, `Unclear`, `Missing`, `Added`) and **inline `Answer it myself` card form** (`Save answer`, `Cancel`, `Ctrl/Cmd+Enter`).
  - `Questions` tab **channel formatter** (`Plain`, `WhatsApp`, `Email`).
  - `Compare` tab **Scope-creep detector** backed by `POST /api/diff` (Workers AI / Groq + `extractJsonText` + `verifyScopeChanges` + safe defaults when AI leaves `impact`/`question` blank + local `detectScopeCreepWithRules` fallback + `45s` client timeout), producing quote-verified `new` / `changed` / `dropped` cards with `Add to brief` / `Add to questions` and included in text/Markdown exports.
  - Mobile 360px polish (`overflow-x: clip` on `#view`, `min-width: 0` on `.cols > *`, `overflow-wrap: anywhere` on `.pt q`), route-level reset of `briefFilter` and `answeringPointId`, and deduplicated `callDiffApi`.
  - Deployed to `https://proofneko.patro15064.workers.dev` (Version ID `e0742707-fd96-4d6f-95e3-5bda5520c42a`, upload 841.89 KiB / gzip 140.01 KiB, startup 52 ms).
- **Skills Pack Phases 0–9:**
  - Installed `.agents/skills/proofneko-*` (13 skills) and verified theme tokens (Phase 0), demo mode + persistent AI-locked banner (Phase 1), smart chat titles (Phase 2).
  - Phase 3: Always-visible **Proof check** audit line on `#/review` for both AI (`Proof check: {X} kept Confirmed · {Y} downgraded to Unclear`) and Rules (`Proof check: rules engine · quotes still verified locally`), refreshed on Re-analyse.
  - Phase 4: Thread-aware chat intake (`extractAnalysisText` in `src/shared/rules.ts`) sends substantive Client/non-You lines for analysis while keeping the full original paste as source of truth for quote verification, source paper highlights, and titles.
  - Phase 5: Empty `#/review` panel (`#cases` + `#new`), 404 links (`Start a case` + `My cases`), empty-source Re-analyse guard, `localStorage` quota/cap-safe `saveCases` returning `boolean` (`"Storage full — delete a case or snapshot before saving more."`), mobile `#title` clamp/wrap, greeting-only `analyzeWithRules` safety.
  - Phase 6: Deterministic **Draft boundary** modal (`Questions` & `Compare` tabs only) with Tone (`Casual`/`Firm`/`Formal`), Channel (`Plain`/`WhatsApp`/`Email`), verbatim Confirmed quotes, flagged scope changes, out-of-scope items, max 5 open questions, `Copy`, `Download .txt`, `Close`.
  - Phase 7: Local per-case **Snapshots** (`CaseSnapshotSchema`, max 10/case dropping oldest with toast, auto-snapshot before Re-analyse and before accepting client reply, Save/Restore/Delete, panel stays open on save/delete, respects 2 MB / 200 case caps).
  - Phase 8: **Export scope certificate** modal & Markdown download (`buildScopeCertificateMarkdown`) strictly separating Confirmed (label + quote only), Unclear, and Missing, plus print CSS hiding chrome/rain.
  - Phase 9: Landing **Run 60s demo** (`#/demo`) enabling demo mode, loading `Messy WhatsApp`, running real analysis, and showing a dismissible demo guide callout; wrote `docs/SUBMISSION.md`.
  - Evidence: `typecheck` + `tsc -p tsconfig.worker.json` exit `0`; `test:unit` **86/86 passed**; local Playwright **19/19 passed** (`2.0m`); `gitleaks` **12 commits, no leaks found**.
- **A1 — Smart case titles from chat threads:**
  - Added `deriveCaseTitle(text, type, maxLen = 80)` in `src/shared/rules.ts` (leaves `stripLinePrefix` and quote verification untouched): strips stacked quote/timestamp/speaker prefixes (`[10:02 am]`, `(10:02)`, `Client:`, `You:`, `Me:`, etc.), skips greeting-only and `< 20`-char lines, falls back to `"{ProjectType} brief"`, trims cleanly to `<= 80` chars at a word boundary, and stays user-editable in Review.
  - Wired into `makeCase` in `src/client/routes/app.ts`; verified with unit tests (`82/82`), local Playwright (`18/18`), and live Playwright (`Messy WhatsApp` + `sample`).
- **A2 — Demo mode & Turnstile honesty:**
  - Added `isDemoMode()` / `syncDemoModeFromUrl()` in `src/client/ui/turnstile.ts` supporting `?demo=1` (also `#/new?demo=1`), `localStorage.pn_demo = "1"`, and `?demo=0` to clear.
  - Added server-side `ALLOW_DEMO_MODE` flag (`src/worker/security.ts`, `src/worker/analyze.ts`, `src/shared/schema.ts`); production leaves `ALLOW_DEMO_MODE` unset so arbitrary `demo: true` POSTs still return `403`, while local/staging/demo deploys with `ALLOW_DEMO_MODE=true` run the full AI path.
  - Added optional `aiLocked` / `aiLockedDismissed` on `CaseRecordSchema` and a persistent, dismissible **AI locked — complete verification for quote-verified analysis** banner on `#/review` (with Turnstile widget mounted inside the banner and **Retry verification & re-analyse** / **Dismiss** buttons) shown only when analysis falls back to Rules-only due to failed verification (never on manual checklist).
  - Added short Demo mode sentence on `#/privacy`.
- **Evidence:**
  - `npm.cmd run typecheck` and `npx.cmd tsc -p tsconfig.worker.json --noEmit` -> exit 0.
  - `npm.cmd run test:unit` -> **80/80 tests passed** across 5 files (`mask.test.ts` 5, `verify.test.ts` 12, `rules.test.ts` 40, `schema.test.ts` 4, `worker.test.ts` 19), covering `verifyPointsWithStats`, `verifyScopeChanges`, `getReadinessVerdict`, `getPreFlightHints`, `detectScopeCreepWithRules`, `POST /api/analyze` `proofStats`, and `POST /api/diff` (quote verification, markdown-fenced JSON, invalid payload 400, empty `impact`/`question` defaults).
  - `npm.cmd run test:e2e` against local `wrangler dev --local` -> **16/16 tests passed** (41.0s), including 360px `#/new` and `#/review` zero-overflow & `>= 44px` preset touch targets.
  - Live `https://proofneko.patro15064.workers.dev` E2E run (`PW_BASE_URL=https://proofneko.patro15064.workers.dev`) -> **16/16 tests passed** (1.3m).
  - Live `env.AI` inference verified end-to-end via remote Wrangler (`aiMode: "workers-ai"`):
    - `POST /api/analyze` (portfolio + blog + contact + `"modern"`) -> `200`, `engine: "ai"`, `provider: "workers-ai"`, `proofStats: { verified: 2, downgraded: 0 }`.
    - `POST /api/diff` (add dark mode, skip blog, move launch `2027-02-01` -> `2027-03-15`) -> `200` in `33.0s`, `engine: "ai"`, returning 3 quote-verified changes (`new`: `"Also add dark mode"`, `dropped`: `"Skip the blog for v1"`, `changed`: `"Move launch to 2027-03-15"` with `beforeQuote: "by 2027-02-01"`).
    - Earlier live probes verified `POST /api/analyze` (`"I need to build a car"` and `"how to draw a pig and horse"`) and `POST /api/reply`.
  - `npx.cmd wrangler secret list` -> `TURNSTILE_SECRET` configured; `/api/health` -> `200 {"ok":true,"turnstileSiteKey":"0x4AAAAAAHFjN8r3ACqfO053","aiMode":"workers-ai"}` and `Permissions-Policy: microphone=(self), camera=(self), geolocation=()`.
  - `npm.cmd audit --audit-level=high` -> `found 0 vulnerabilities`; `gitleaks detect --source . --verbose` -> `no leaks found`; static pattern scan clean (`Math.random` only in `rain.ts`, single `setHtml` helper, no `unsafe-inline`/`unsafe-eval` in `script-src`).

- **150-example general root-cause hardening (Rounds 1–3):**
  - `src/shared/verify.ts`: expanded `CONTRADICTION_TOPICS` (`livestream`, `livestreaming`, `catering`, `analytics`, `newsletter`, `shipping`, `comments`, `subscriptions`) and added stem-aware dynamic contradiction matching (`topicStemPattern`, reused in `isQuoteAmbiguousOrContradicted` and `rules.ts`) so singular/plural pairs (e.g. `newsletters`/`newsletter`, `comments`/`comment`) are caught without false positives on `no fees`/`no errors`/`no limits`.
  - `src/shared/rules.ts`:
    - Expanded `PROJECT_HINT_RE` & `REQUIREMENT_VERB_RE` (fixed `train` false-positive on fixture `14-non-project-recipe` by matching `training` or `train <object>`).
    - Removed `DIGITAL_CONTENT_GAP` (`Content owner`) from `Design` so non-web design briefs never leak web launch questions.
    - Fixed `Event` `Guest count and audience` regex for hyphens/singulars and additional participant nouns (`riders`, `runners`, `cyclists`, `players`, `volunteers`, `donors`, `founders`, `visitors`, `delegates`, `learners`, `kids`, `children`).
    - Hardened `detectDomain`: strips instruction-like sentences; excludes brick-and-mortar shops (`coffee shop`, etc.); added `isSupplierResearch` guard before `Design`; tightened `html\s+(?:page|site|template)` and added `woocommerce` + `(contact|about|pricing|...) page` / `contact form`; removed bare `design a` catch-all from `Design`; guarded `deck` against `pitch deck`/`slide deck` (preserving fixture `24-branding-figma-deck`); guarded `Event` against hijacking `Design`/`Media` deliverables when no event-organizing verb is present; added `summit`, `demo day`, `townhall`, `symposium`, `retreat`, `banquet`, `5k`, `race`, `tournament`, `expo`.
    - Updated `deriveCaseTitle` to skip `INSTRUCTION_LIKE_RE` lines when another substantive line exists.
    - Added `SCOPE_MATCH_STOPWORDS` in `detectScopeCreepWithRules` to prevent verb collisions (e.g. `skip`).
  - `src/client/routes/app.ts`: short-circuited `extractPastedReply` and `runScopeCheck` in demo mode when `isServerDemoModeEnabled()` is false (matching `/api/analyze`), eliminating expected `403` console errors on `/api/reply` and `/api/diff` while keeping production Turnstile enforcement intact.
  - **Evidence:**
    - 3 × 50 = 150 randomized examples (`eval50.ts`, `eval50_round2.ts`, `eval50_round3.ts` in scratch dir):
      - Round 1: `50/50` accepted, `0` web leaks, `0` bad titles, `0` quote failures, `0` contradiction/date/injection misses (2 subjective labels: kids treasure hunt -> `Event`, cello melody -> `Media`).
      - Round 2: `50/50` zero failures across every check; Charity Fundraiser Gala check 4/4 passed.
      - Round 3: `50/50` zero failures across every check; scope-creep check 3/3 verified (`dropped`, `new`, `changed`).
    - `npm.cmd run typecheck` & `npx.cmd tsc -p tsconfig.worker.json --noEmit`: exit `0`.
    - `npm.cmd run test:unit`: **86/86 passed** (5/5 files).
    - `npm.cmd run build`: exit `0` (380ms).
    - `npm.cmd run test:e2e` against local `wrangler dev --local`: **20/20 passed** (1.0m).
    - `gitleaks detect --source . --verbose`: `24 commits scanned`, `no leaks found`.
    - Deployed to `https://proofneko.patro15064.workers.dev` (Version ID `b28b893a-8352-479d-86e5-da3fe3d511d7`).
    - Live production verification:
      - `GET /api/health` -> `200 {"ok":true,"turnstileSiteKey":"0x4AAAAAAHFjN8r3ACqfO053","aiMode":"workers-ai","demoModeEnabled":false}`.
      - Direct `POST /api/analyze`, `POST /api/reply`, `POST /api/diff` with valid schemas and no Turnstile -> all `403 {"error":"bad_input"}`.
      - Live browser check (`?demo=1#/new`, Charity Gala + pasted reply + Compare scope creep, brochure for charity marathon, WhatsApp injection + contact form page): `apiCallsDuringDemoBrowserFlow: ["200 /api/health"]`, `consoleErrors: []`, `pageErrors: []`, all assertions passed.

- **Multi-format real-browser hardening (Batches 4–10, 350 real-world cases across `.eml`, `.pdf`, `.docx`, `.md`, `.txt`, `.csv`, `.tsv`, `.json`, `.rtf`, `.log`, `.bin`, `.wav`, voice notes & internet gigs):**
  - `src/client/ui/upload.ts`:
    - Added zero-dependency `extractEmailText` (with `decodeQuotedPrintable` + `decodeMimeWords` Q/B decoding, folded headers, `multipart/alternative` preferring `text/plain` over stripped `text/html`, keeping clean `Subject:` + body without raw RFC headers).
    - Added zero-dependency `extractRtfText` (skips metadata groups like `fonttbl`/`colortbl`/`stylesheet`/`info`, decodes `\par`/`\line`/`\tab`/`\'xx`, and preserves escaped `\$`, `\%`, `\&`, `\#`, `\_`, `\-`, `~`).
  - `src/shared/rules.ts`:
    - Added `EMAIL_HEADER_RE` so raw pasted email headers are never misclassified as chat threads in `extractAnalysisText` or picked as titles in `deriveCaseTitle`.
    - Added `isCsvHeaderRow` so `deriveCaseTitle` skips CSV column header rows.
    - Expanded `PROJECT_HINT_RE` with technical specs (`webhook`, `docker`, `script`, `cli`, `postgres`, `pipeline`, `etl`, `microservice`, `cron`, `scraper`, `endpoint`, `graphql`, `sdk`) and removed passive domestic nouns (`house`, `room`, `kitchen`) that accepted descriptive prose.
    - Hardened `detectDomain`:
      - Replaced bare `hosting` in `hasWebWord` with explicit web-hosting phrases so `"hosting a workshop/dinner/party"` stops hijacking into `Website`.
      - Added `isDataPipelineOrBot` (including `n8n`, `zapier`, `make.com`, `automated workflow`, `workflow automation`) and excluded Shopify/WooCommerce API/webhook/order-webhook mentions from `hasWebWord`.
      - Expanded `hasSiteWord` exclusions for `on-site`, `off-site`, and physical-site phrases (`site study`, `site assessment`, `warehouse site`, etc.).
      - Replaced bare `workflow` in `Software` with `workflow automation` / `automated workflow` / `n8n` / `zapier`.
      - Fixed `Media` plural nouns (`videos`, `reels`, `animations`, `films`, `podcasts`, `tiktoks`, `documentaries`, `voiceovers`, `jingles`, `soundtracks`), scoped `commercial` to TV/video/ad commercials, removed bare `episode` from `hasMediaProdVerb`, and added `isMediaForApp` so video/voiceover promos *for* an app stay `Media`.
      - Expanded `Design` for `adobe illustrator`, `indesign`, `photoshop`, `canva`, `postcard`, `stickers`, `print-ready`, and product/bottle/wine labels; prevented `Media` from hijacking graphic assets (cover art, thumbnails) when no production verb exists; broadened `isSupplierResearch` for `compar(e|ing)` and `packaging (suppliers|vendors|manufacturers|waste|costs|terms)`.
      - Fixed `Physical`: converted `deck` to positive physical-deck patterns (eliminating `"presentation deck"` homonym), guarded `drone` against `footage`/`aerial`/`clips`/`video`, `table` against `runner`/`cloth`/`seating`/`chart`, `booth` against `backdrop`/`banner`/`graphics`, and added carpentry nouns (`desk`, `chair`, `wardrobe`, `workbench`, `gazebo`, `greenhouse`, `trellis`, `railing`, `stairs`, `gate`, etc.).
      - Expanded `Event` nouns (`trivia night`, `dinner`, `luncheon`, `reception`, `ceremony`, `celebration`, `charity dinner/night/auction`) and `Guest count and audience` nouns (`employees`, `staff`, `engineers`, `clients`, `partners`, `family members`, `families`, `adults`, `couples`, etc.).
    - Added non-English Latin stopword detection in `checkRequestProblem` (Spanish/French/German/Portuguese) catching unaccented non-English briefs without affecting English.
  - **Evidence (all run against real local Chromium + `wrangler dev --local`):**
    - Batch 4 (50 cases): `43/50` → fixed → **`50/50`** (`0` page errors).
    - Batch 5 (50 fresh cases, multi-page PDFs, DOCX tables, folded/HTML/fwd/base64 `.eml`): `44/50` → fixed → **`50/50`** (`0` page errors).
    - Batch 6 (50 fresh cases): `42/50` → fixed → **`50/50`** (`0` page errors).
    - Batch 7 (50 fresh cases): `45/50` → fixed → **`50/50`** (`0` page errors).
    - Batch 8 (50 fresh cases): `45/50` → fixed → **`50/50`** (`0` page errors).
    - Batch 9 (50 fresh cases): `49/50` → fixed → **`50/50`** (`0` page errors).
    - Batch 10 (50 completely fresh unseen cases): **`50/50` FIRST TRY** (`0` failures, `0` page errors).
    - Repo gates: `typecheck` exit `0`, `tsc -p tsconfig.worker.json --noEmit` exit `0`, `test:unit` **86/86 passed**, `build` exit `0` (276ms), `gitleaks` **25 commits scanned, no leaks found**, `test:e2e` **20/20 passed** (`54.1s`).
    - Deployed to `https://proofneko.patro15064.workers.dev` (Version ID `1bcee695-d415-413b-94cc-7a5c403942bf`).
    - Live production verification: `apiStatuses: { analyze: 403, reply: 403, diff: 403 }`, `consoleErrors: []`, `pageErrors: []`, `warehouse.eml` -> `General` (`hasWebLeak: false`), `desk.rtf` -> `Physical` preserving `Budget $1,100.`, `branding.csv` -> `Design` skipping header row, `n8n` -> `Software`, `es.eml` -> rejected on `#/new`, `brief.wav` -> `Transcribe audio` button visible.
    - Caveat: `.wav` uploads verified browser upload UI + player + `Transcribe audio` control; real speech-to-text Whisper inference (`POST /api/transcribe`) is Turnstile-gated in production and covered via mocked Workers AI in `worker.test.ts`.
- **README & live screenshot showcase (plus `page` stopword fix):**
  - Caught live scope-creep stopword collision while inspecting `05-scope-creep.png`: `"Skip the checkout page for now."` matched `"Menu page"` on `"page"`. Added generic UI nouns (`page`, `pages`, `form`, `card`, `item`, `feature`, `section`, `option`, `view`, `screen`, `module`, `mode`, `plan`, `flow`, `part`, `step`, etc.) to `SCOPE_MATCH_STOPWORDS` in `src/shared/rules.ts`.
  - Redeployed live (`3100fe9f-04ef-4919-af67-4bf550a45c3a`); verified `86/86` unit tests, `typecheck`, `build`.
  - Captured 8 fresh live screenshots into `docs/screenshots/` (`01-landing.png` through `08-mobile-360.png`) using `reducedMotion: 'reduce'` so headlines and red strings render complete, confirming `"Dropped: And checkout by 2027-03-10"` in `05-scope-creep.png`.
  - Rewrote `README.md` with ProofNeko logo SVG, live links, visual gallery, full feature list, Mermaid architecture diagram, judge 60s demo guide, engineering journey, and verified gate table.
- **Features F1–F7 & README sync:**
  - **F1 (Rework prevented scorecard):** Added deterministic scorecard inside Cost of Guessing showing Confirmed, Unclear, Missing, High-risk open counts and silent-guess/rework sentence.
  - **F2 (Proof heat legend + jump-to-card):** Added semantic highlight legend (`Green = Confirmed quote · Amber = Unclear term`) on `#paper`, keyboard activation (`tabindex="0"`, `Enter`/`Space`, `:focus-visible` solid outline), and `briefFilter = 'all'` reset on jump-to-card.
  - **F3 (Client reply -> proof diff):** Added `verifyReplyAgainstBrief` in `src/shared/rules.ts` + `ReplyProofDiffSchema` in `pn2` + **Verify reply** button and 3-section UI on Client tab (`Newly supported`, `Still open`, `Contradicts prior Confirmed` showing both quotes verbatim), never auto-promoting without `verify.ts` rules.
  - **F4 (Assumption ledger):** Inline `Answer it myself` marks answered Missing/Unclear items with `isAssumption: true` (`status: 'added'`, badge `Assumption — not in source`), adds `Clear assumption`, guards in `verify.ts` so Assumptions can never be `Confirmed`, and separates `Assumptions (not in source)` in Boundary Pack & Scope Certificate.
  - **F5 (Read-only masked share):** Added `Share read-only link` -> `#/share/...` encoded via `SharePayloadSchema` with `maskContactInfo` applied to title, quotes, assumptions, and open questions (no raw full text dump, strictly read-only UI, never overwrites viewer's `pn2`).
  - **F6 (Send pack):** Added `Download send pack` (`send-pack.md` via `buildSendPackMarkdown`) combining Scope Certificate, Open Questions, and deterministic Boundary Message.
  - **F7 (Scope freeze on Mark approved):** `Mark approved` records `scopeFrozenAt`, creates an immutable `Scope freeze` snapshot (max-10 logic), adds freeze footer to Certificate & Send Pack (`Scope frozen at {time}; timestamped record, not a legal signature`), and preserves frozen snapshots across later edits.
  - **README.md sync:** Synced one-liner, F1–F7 feature list, accurate local/deploy scripts, and non-goals without modifying demo paths.
  - **Evidence:** `typecheck` exit `0`, `tsc -p tsconfig.worker.json --noEmit` exit `0`, `test:unit` **89/89 passed**, `build` exit `0` (614ms), `gitleaks` **27 commits scanned, no leaks found**, local Playwright E2E **21/21 passed** (`2.0m`), deployed live (`6cde0650-c35c-4b22-857a-051e7158779c`), live production verification across 12 unseen real-world cases covering F1–F7 (`verify_12_unseen_live.mjs` — plus fixed `colou[rs]`/`rs` currency regex bug, `"cut budget"` guard, `Design` artwork/sleeves, word-boundary reply fallback & instruction clause filtering, and F3 contradiction cross-check) & `LIVE_403_CHECK` (`analyze: 403, reply: 403, diff: 403`).
- **Chaotic out-of-template live audit (`W1–W12`) & general root-cause fixes:**
  - Audited against 12 chaotic unstructured real-world briefs (`W1–W12`: CPA bookkeeping, Blender/Unity GLB, AutoCAD floorplan, ESP32 LoRaWAN IoT, curly quotes + NBSP + CRLF + accents + em-dash, Discord slang/typos, 8-bit chiptune game audio, 2,800-char multi-section doc with buried contradiction + PII, 29-char minimum edge, numbered 6-item reply, bulleted prompt injection, 18-module endpoint spec). First chaotic run caught 3 real bugs (`9/12` passed, `3` failed: `W4`, `W8`, `W12`).
  - `src/shared/rules.ts` & `src/shared/verify.ts`:
    - Added general technical/engineering/CAD/IoT/audio terms to `PROJECT_HINT_RE`, `REQUIREMENT_VERB_RE`, and `detectDomain` (`Physical` / `Software` for CSV/endpoint/schema specs and embedded hardware).
    - Fixed `extractAnalysisText` so multi-section documents (`Project Overview:`, `Core Workflow:`, `Footnote from VP Operations:`) are not mistaken for chat threads and never silently drop trailing notes.
    - Supported 0–2 modifier words between negation verbs and topic nouns in `findContradictionTopics` and `analyzeWithRules` (catching multi-word phrases like `drop automated SMS alerts` cleanly and deduplicating within one negation span), plus expanded `CONTRADICTION_TOPICS` (`sms`, `alerts`, `gps`, `sso`, `twilio`, etc.).
    - Updated `verifyReplyAgainstBrief` so deadline/date conflicts against verbatim source quotes remain flagged even after an `unclear` point has been noted (`added`) or when downgraded for an unrelated contradiction.
  - Added regression unit test in `tests/unit/rules.test.ts`.
  - **Evidence:** `typecheck` exit `0`, `tsc -p tsconfig.worker.json --noEmit` exit `0`, `test:unit` **90/90 passed**, `build` exit `0` (557ms), local Playwright E2E **21/21 passed** (`2.1m`), deployed live (`8937d6a5-c2a5-4fcd-aac0-e4a7570f317d`), live chaotic browser audit **`12/12 passed`** (`verify_12_truly_wild_live.mjs`: `W1–W12`, zero console/page errors, zero 360px overflow, zero PII leaks in share URL/view, all Confirmed quotes verbatim in source).

## Blocked / Pending Suraj
- Optional `GROQ_API_KEY`: ProofNeko now runs Cloudflare Workers AI (`@cf/meta/llama-4-scout-17b-16e-instruct` + `@cf/openai/whisper`) by default for anyone opening the app. If you also want Groq (`openai/gpt-oss-20b`) as the primary engine, run `npx wrangler secret put GROQ_API_KEY` (and enable Zero Data Retention in Groq console Data Controls).
- Phase 7 held per Suraj's request until additional features are added.
