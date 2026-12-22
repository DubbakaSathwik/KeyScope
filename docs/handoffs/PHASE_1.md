# Phase 1 handoff: backend

**A. Phase.** 1, complete 2026-12-22 (tasks T-101 to T-108).

**B. Completed.** FastAPI service in `backend/`: health, scan, text, image analysis, image generation, access check, judge, helper; Gemini and NVIDIA providers; rate limits, 6 MB body limit, security headers, one error format; static file serving with a content policy built from the site's own inline scripts.

**C. Verified.**
- 119 automated tests against stand-in providers.
- The real server, run locally with made-up keys against live Gemini and NVIDIA: bad key, unknown model and retired model each gave the right message. The made-up keys did not appear in the server log.

**D. Test results.** 119 passed, 98% coverage (gate: 95%). Covered: every scan status, no generation call during a scan, provider failures, blocked and empty answers, fake or oversized images, code guessing, limits, judge prompt injection and malformed replies, secrets in logs and replies, path traversal, redirects. Ruff, strict mypy and Bandit are clean; pip-audit found no known vulnerabilities.

**E. Security review.** Keys are secret types, sent in headers only to fixed hosts, and never in addresses, logs or replies. Validation errors name fields without repeating values. The judge endpoint refuses model or provider fields. The access check runs before the shared limits, so strangers cannot use them up.

**F. Issues.**
- No successful call has been made to a real model yet. Needs keys in Phase 3.
- NVIDIA image format, its paid-plan and quota codes, and the default judge model are unproven.
- NVIDIA image models are recognised by name, so an unusual name may be missed.
- "Supported" for image analysis means the model accepted a picture, not that it read it well.
- `TRUSTED_IP_HEADER` must be confirmed on Render in Phase 4. If left empty, visitors behind Render's proxy may share one limit.
- An answer that names its own maker can still reveal it to the judge.
- FastAPI's test client warns that it will move from httpx to httpx2. Tests only.
- Not committed or pushed. The GitHub repository does not exist yet.

**G. Files.** `app/main.py` (assembly), `security.py`, `errors.py`, `schemas.py`, `routes.py`, `config.py`, `providers/`, `services/scan.py`, `services/owner.py`, `tests/`.

**H. Environment.** Names and purposes are in `backend/.env.example`. No real values are set.

**I. Test accounts.** None needed.

**J. Backend summary.** No Supabase, database, RLS or migrations. The API contract is in ARCHITECTURE.md.

**K. R2 summary.** Not applicable. No files are stored.

**L. Checklist.**
- [x] All planned endpoints work against stand-in providers
- [x] Every error code is documented, checked by a test
- [x] Lint, types, Bandit and dependency audit clean
- [x] No secret in logs or replies, checked by a test
- [ ] Real Gemini and NVIDIA success (Phase 3)
- [ ] Trusted address header confirmed on Render (Phase 4)

**M. Next phase.** Phase 2, front end: tasks T-201 to T-206.

**N. Context for a fresh session.** Read CLAUDE.md, PROJECT_STATE.md, DECISIONS.md and ARCHITECTURE.md. Build `frontend/` with Next.js static export, React, TypeScript 6.0.x and Tailwind without its reset, porting `design/` screen by screen. Before judging, replace the exact model name with "[model]" in the question and answer (D-11). In development `/openapi.json` gives the types. Write docs/handoffs/PHASE_2.md, then stop.

Commands, from `backend/`:
```
uv sync
uv run pytest --cov
uv run uvicorn app.main:create_app --factory --reload --no-access-log
```
