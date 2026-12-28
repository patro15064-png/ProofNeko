---
name: security-gate
description: Run every release-blocking security check from docs/PRD.md Section 6 and collect command output as evidence.
---

# Security Gate

Run these checks before deployment (Phase 5) and after security-relevant changes:

1. **Secrets scan:**
   `gitleaks detect --source . --verbose`
   and verify `.env*`, `.dev.vars*` are in `.gitignore` and not tracked (`git ls-files`).
2. **Dependency audit:**
   `npm.cmd audit --audit-level=high`
3. **No risky code patterns:**
   Search `src/` for `innerHTML`, `outerHTML`, `document.write`, `eval(`, `new Function`, `Math.random`, `Access-Control-Allow-Origin: *`, `unsafe-inline`, `unsafe-eval`.
4. **Headers & CORS:**
   Verify `src/worker/security.ts` enforces same-origin `Origin` check, `application/json`, 32 KB body cap, CSP without `unsafe-inline`/`unsafe-eval` for scripts (Turnstile domain allowed), HSTS, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `frame-ancestors 'none'`, `Permissions-Policy: microphone=(self)`.
5. **Privacy / no-logging check:**
   Verify Worker never logs request text, reply text, or secret values.
6. **Tests:**
   `npm.cmd run test:unit` and `npm.cmd run test:e2e` (including XSS, prompt injection, oversized body, forged link tests).
7. **Licences:**
   Verify `THIRD_PARTY_NOTICES.md` exists and covers rain effect (Lucas Bebber / Codrops), Special Elite (Apache 2.0), Courier Prime (OFL), and npm packages.
8. Record every command and its actual result in `docs/PROGRESS.md`.
