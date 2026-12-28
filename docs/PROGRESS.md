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
- **Done:** Deployed to Cloudflare Workers at `https://proofneko.patro15064.workers.dev` (Version ID `c3d317f7-ea66-4b2e-8ae5-851928a702a4`, upload 805.64 KiB / gzip 130.38 KiB, startup 42 ms). Ran live signed-out QA (headers, negative API checks, 360/768/1440px routes, keyboard focus, reduced motion, offline sample case, live analysis fallback).
- **Evidence:**
  - `npm.cmd run test:unit` -> **55/55 tests passed** (5 files, including Phase 5 regression tests for Turnstile hostname mismatch, fail-closed `RATE_LIMITER`, `<OPEN_ITEMS>` masking & delimiting, and 200-case storage cap).
  - `tests/e2e/proofneko.spec.ts` -> **8/8 tests passed** (including bad PDF upload, full client-link -> reply-link roundtrip with contact masking, unmatched reply quote rejection, offline `#/sample` with zero `/api/` calls, approval reset, forged link, malformed storage, delete all, reduced motion).
  - GitHub API confirmed `secret_scanning: enabled` and `secret_scanning_push_protection: enabled` on `patro15064-png/ProofNeko`.
  - Security headers verified on `/` and `/api/health`: strict CSP (`script-src 'self' https://challenges.cloudflare.com`, no `unsafe-inline`/`unsafe-eval` for scripts, `frame-ancestors 'none'`), HSTS, `nosniff`, `Referrer-Policy: no-referrer`, `Permissions-Policy: microphone=(self), camera=(), geolocation=()`, `X-Frame-Options: DENY`, no permissive CORS.
  - Negative API checks: cross-origin `POST /api/analyze` -> `403` (no CORS); non-JSON -> `415`; 33 KB body -> `413 {"error":"too_long"}`; missing Turnstile secret -> fails closed `403 {"error":"bad_input"}`.
  - Routes `/`, `#/new`, `#/sample`, `#/cases`, `#/privacy`, `#/terms`, `#/does-not-exist`: `overflow360: 0`, `pausePos360: "static"`, `tabletOverflow: 0`, `tabletPausePos: "static"`, `errors: []`.
  - Reduced motion defaults rain button to `Play rain`. Keyboard `Tab` focuses `A` (`ProofNeko`). Offline `#/sample` loads cleanly after initial visit. Live analysis gracefully falls back to `Rules only` (`✓ 1 confirmed`, `＋ 0 added`).
  - Live mobile (`360px`) Playwright timings: cold first-visit TTFB `696 ms`, FCP `4640 ms`, LCP `4640 ms`, Load `11333 ms`; **warm reload TTFB `261 ms`, FCP `596 ms`, Load `926 ms`**. (Formal Lighthouse score deferred until before Phase 7.)

## Blocked / Pending Suraj
- `GROQ_API_KEY` (set via `npx wrangler secret put GROQ_API_KEY`; also enable Zero Data Retention in Groq console Data Controls). Without it, live `/api/analyze` fails closed and the client cleanly falls back to `"Rules only"`.
- `TURNSTILE_SITE_KEY` & `TURNSTILE_SECRET` (optional Turnstile widget setup if Suraj wants live AI enabled with bot protection).
- Fine-grained GitHub token scoped only to `ProofNeko` (optional; `secret_scanning` and `secret_scanning_push_protection` are already `enabled`).
- Phase 7 held per Suraj's request until additional features are added.
