# ProofNeko

ProofNeko turns a vague client request into a checked brief. **No proof, no "Confirmed".**

Team New Horizon: Suraj Patro (lead, build), Gowtham Varanasi (planning).

## Labels

| Label | Meaning |
|---|---|
| Confirmed | Stated in the request, with a quote that code found in the text |
| Unclear | Mentioned but vague, optional or contradictory |
| Missing | A needed decision the request never addresses |
| Added | Supplied by the user or client. Never counted or styled as Confirmed |

## Architecture

- Vanilla TypeScript + Vite client (no React/Next.js rewrite; preserves `design/source.html`).
- Cloudflare Worker serving static assets and `/api/*` (`/api/health`, `/api/analyze`, `/api/reply`).
- Zod schema validation on every boundary.
- Groq for AI analysis with strict JSON output, plus deterministic `rules.ts` fallback.
- Shared `verify.ts` quote verifier run on both the Worker and browser.

## Docs

- [PRD](docs/PRD.md)
- [Progress](docs/PROGRESS.md)
- [Decisions](docs/DECISIONS.md)
- [Third-party notices](THIRD_PARTY_NOTICES.md)
