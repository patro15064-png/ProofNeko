# ProofNeko Progress

## Plan (Phases 0–7)
- [x] Phase 0: Repository and guardrails
- [x] Phase 1: Port and fix frontend (Vite + TypeScript, 9 bug fixes, assets extracted, generated night-city image)
- [x] Phase 2: Proof core (`src/shared/` + unit tests + 22 fixtures)
- [x] Phase 3: Worker API and Groq AI (Zod, Turnstile, rate limit, rules fallback, honest copy F14)
- [x] Phase 4: Reply loop and links (F9, F10, F11 + E2E test)
- [x] Phase 5: Security gate (`security-gate` + `security-auditor` + all 2 medium / 6 low fixes)
- [x] Phase 6: Deploy and live QA (`https://proofneko.patro15064.workers.dev`)
- [ ] Phase 7: Submission docs and final report (**HOLD per user request — waiting for additional features**)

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
- **Done:** Created Cloudflare Turnstile widget `"ProofNeko"` (`0x4AAAAAAHFjN8r3ACqfO053`) and uploaded `TURNSTILE_SECRET` to Cloudflare Worker secrets; fixed `wrangler.jsonc` `compatibility_date` (`2026-12-22`); added Cloudflare Workers AI (`env.AI`, `@cf/meta/llama-4-scout-17b-16e-instruct` + `@cf/openai/whisper`) as the default built-in base AI for all visitors (with `GROQ_API_KEY` optional as priority #1 and local `rules.ts` fallback); added `POST /api/transcribe` and automatic `MediaRecorder` + Web Audio live mic meter + Whisper fallback for `Dictate` (plus `interimResults` live preview and uploaded audio transcription); added `POST /api/ocr` + `📷 Camera` live capture modal and photo upload OCR via `@cf/meta/llama-4-scout-17b-16e-instruct` vision (and updated `Permissions-Policy` to `microphone=(self), camera=(self), geolocation=()`); added `🔊 Read text` / `🔊 Read brief` / `🔊 Read questions` voice read-aloud (`speechSynthesis`); expanded `ProjectType` / `ConcreteProjectType` (`Auto`, `Website`, `App`, `Design`, `Software`, `Media`, `Physical`, `Event`, `General`) and context-aware question & reply matching (including general how-to/art questions like `"how to draw a pig and horse"`); fixed CRLF/NFC source highlighting, `Compare` deleted-item tracking, `Client` reply approval & dismiss, binary/audio upload handling, WebGL resize, and `@media print`. Deployed to `https://proofneko.patro15064.workers.dev` (Version ID `90314c11-67ea-44f6-9423-573e0ad4662d`, upload 831.69 KiB / gzip 138.20 KiB, startup 22 ms).
- **Evidence:**
  - `npm.cmd run typecheck` and `tsc -p tsconfig.worker.json --noEmit` -> exit 0.
  - `npm.cmd run test:unit` -> **71/71 tests passed** across 5 files (including `"how to draw a pig and horse"` -> tailored art questions, Workers AI default model + quote verification, Whisper `/api/transcribe`, Vision `/api/ocr`, natural reply matching, `"I need to build a car"` -> `Physical`, and Groq `reasoning_effort: 'low'`).
  - `npm.cmd run test:e2e` against local `wrangler dev --local` -> **15/15 tests passed** (29.6s).
  - Live `https://proofneko.patro15064.workers.dev` E2E run (`PW_BASE_URL=https://proofneko.patro15064.workers.dev`) -> **15/15 tests passed** (1.1m).
  - Live `env.AI` inference verified end-to-end via remote Wrangler (`aiMode: "workers-ai"`): `POST /api/analyze` (`"I need to build a car"`) -> `200`; `POST /api/analyze` (`"how to draw a pig and horse"`) -> `200` (`engine: "ai"`, `provider: "workers-ai"`, `Confirmed: Draw a pig and horse`, missing `Project Purpose`, `Drawing Style`, `Target Audience`, `Use Case`); `POST /api/reply` -> `200`.
  - `npx.cmd wrangler secret list` -> `TURNSTILE_SECRET` configured; `/api/health` -> `200 {"ok":true,"turnstileSiteKey":"0x4AAAAAAHFjN8r3ACqfO053","aiMode":"workers-ai"}` and `Permissions-Policy: microphone=(self), camera=(self), geolocation=()`.
  - `npm.cmd audit --audit-level=high` -> `found 0 vulnerabilities`; `gitleaks detect --source . --verbose` -> `no leaks found`.

## Blocked / Pending Suraj
- Optional `GROQ_API_KEY`: ProofNeko now runs Cloudflare Workers AI (`@cf/meta/llama-4-scout-17b-16e-instruct` + `@cf/openai/whisper`) by default for anyone opening the app. If you also want Groq (`openai/gpt-oss-20b`) as the primary engine, run `npx wrangler secret put GROQ_API_KEY` (and enable Zero Data Retention in Groq console Data Controls).
- Phase 7 held per Suraj's request until additional features are added.
