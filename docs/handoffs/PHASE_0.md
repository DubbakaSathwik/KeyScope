# Phase 0 handoff: specification and architecture

**A. Phase.** 0, complete 2026-12-22. The owner asked to pause after every phase.

**B. Completed.** Requirements (27), feature matrix (17 features), architecture with API contract, decisions, task plan, project state, CLAUDE.md, .gitignore. Design package copied to `design/` and the product document to `docs/`. The package's own CLAUDE.md was left out because its sign-in and hosting notes are outdated.

**C. Verified.** Every requirement appears in the matrix and the plan. No provider keys in the supplied files. Docker, Node, Python, uv and Chromium are usable here.

**D. Test results.** No application code, so no application tests. Live calls to Gemini with made-up keys returned 400 `API_KEY_INVALID` and 401 for the `AQ.` form. Its live API description confirms that models do not list input or output types.

**E. Security review.** Design level only: access code for the owner's NVIDIA key, keys in memory only, fixed provider hosts, no key in logs or replies, blind judge, per-minute limits.

**F. Issues.**
- NVIDIA chat API is now allowed and lists 33 models. Retired models return 410. Its image host is not allowed yet, and the image format comes from search summaries.
- The GitHub login in this workspace is invalid. Nothing is committed or pushed.
- CodeQL versus Semgrep to be rechecked in Phase 4.

**G. Files.** `docs/PROJECT_SPEC.md`, `FEATURE_MATRIX.md`, `ARCHITECTURE.md`, `DECISIONS.md`, `IMPLEMENTATION_PLAN.md`, `PROJECT_STATE.md`.

**H. Environment.** NVIDIA_API_KEY, ACCESS_CODE, JUDGE_MODEL, HELPER_MODEL, TRUSTED_IP_HEADER, APP_ENV, PORT. None set yet.

**I. Test accounts.** None. The app has no accounts.

**J. Backend summary.** Not built. No Supabase, database, RLS or migrations in this project.

**K. R2 summary.** Not applicable. No files are stored.

**L. Checklist.**
- [x] Deployment selections recorded
- [x] Requirements traceable to features and tasks
- [x] Design inventoried and copied
- [x] API contract and error codes defined
- [x] Security requirements defined
- [x] Exit gate defined for each phase
- [ ] Repository created on GitHub
- [x] NVIDIA chat API reachable from the workspace
- [ ] NVIDIA image host reachable (needed in Phase 3)

**M. Next phase.** Phase 1, backend: tasks T-101 to T-108.

**N. Context for a fresh session.** Read CLAUDE.md, PROJECT_STATE.md, ARCHITECTURE.md and DECISIONS.md. Build `backend/` with FastAPI, Pydantic and httpx, locked with uv. Follow the API and error tables exactly. Order: settings and errors, protections, Gemini, NVIDIA, scan, tests, judge and helper, static files. Unit tests use recorded provider replies. Write docs/handoffs/PHASE_1.md, then stop.
