# ProofNeko Progress

## Plan (Phases 0–7)
- [x] Phase 0: Repository and guardrails
- [ ] Phase 1: Port and fix frontend (Vite + TypeScript, 9 bug fixes, assets extracted, generated night-city image)
- [ ] Phase 2: Proof core (`src/shared/` + unit tests + 20+ fixtures)
- [ ] Phase 3: Worker API and Groq AI (Zod, Turnstile, rate limit, rules fallback, honest copy F14)
- [ ] Phase 4: Reply loop and links (F9, F10, F11 + E2E test)
- [ ] Phase 5: Security gate (`security-gate` + `security-auditor`)
- [ ] Phase 6: Deploy and live QA
- [ ] Phase 7: Submission docs and final report (stop before Round 3)

## Phase 0: Repository and guardrails
- **Done:**
  - Created public GitHub repository `https://github.com/patro15064-png/ProofNeko`.
  - Saved PRD to `docs/PRD.md`; copied `ProofNeko-Frontend-Social-Icons.html` untouched to `design/source.html`.
  - Initialised Git (`main`) with GitHub no-reply email `284531464+patro15064-png@users.noreply.github.com`.
  - Added `.gitignore`, `AGENTS.md`, `README.md`, `docs/DECISIONS.md`, `.gitleaks.toml`.
  - Audited and installed third-party skills into `.agents/skills/` (`wrangler`, `workers-best-practices`, `turnstile-spin`, `web-perf` from `cloudflare/skills@632f781b4a1f889050af7dbf70e83375135ba1ad`; `webapp-testing` from `anthropics/skills@719bc4d770751e89b8937629f83a2f87bcdef070`).
  - Added project skills (`quote-proof`, `security-gate`, `submission`), read-only subagents (`security-auditor`, `ui-auditor`), and `.agents/hooks.json` + `.agents/hooks/guard.mjs`.
  - Installed Gitleaks 8.30.1 via winget.
- **Evidence:**
  - All 8 hook tests passed (`rm -rf`, `git push --force`, write `.env`, edit `.dev.vars`, `echo > .env`, `Set-Content .dev.vars` denied; `npm.cmd test`, write `README.md` allowed).
  - Gitleaks scan clean after narrow allowlist for upstream doc placeholder `sk-live-abc123...` in `workers-best-practices/references/configuration.md:82`.
- **Not done / Notes:**
  - GitHub CLI currently uses an OAuth token with `repo` scope; Suraj may replace it with a fine-grained token scoped only to `ProofNeko`.
  - Enable GitHub secret scanning and push protection in repo settings (Suraj action, listed for final summary if API doesn't allow on free/public).
- **Known bugs:** The 9 bugs listed in PRD Section 3 (to fix in Phase 1).
