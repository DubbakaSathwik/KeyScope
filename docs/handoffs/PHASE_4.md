# Phase 4 handoff: testing, security and hosting files

**A. Phase.** 4, 2026-12-22. T-401, T-403, T-404 and T-405 complete. T-402 is written but has never run on GitHub. T-304 from Phase 3 is still blocked.

**B. Completed.** Dockerfile, Render Blueprint, CI, weekly security scan, live-site check, Dependabot, accessibility tests, load test, README, SECURITY, DEPLOYMENT, TEST_REPORT, HANDOFF.

**C and D. Verified, with results.** See ../TEST_REPORT.md.

**E. Security review.** See ../../SECURITY.md. Two problems found and fixed: large photos could stop the server, and forwarded addresses from local connections were trusted.

**F. Issues.**
- No real model has answered yet.
- GitHub refuses pushes until the Claude GitHub App has access, so CI is unproven.
- `render.yaml` was written from search summaries of Render's docs and has not been accepted by Render yet.
- The visitor-address header on Render is unconfirmed; the live-site check covers it.
- Safari, Firefox, real phones and screen readers are untested.

**G. Files.** `Dockerfile`, `render.yaml`, `.github/`, `scripts/`, `backend/app/security.py` (`ImageSlots`), `frontend/e2e/accessibility.spec.ts`.

**H. Environment.** See ../ARCHITECTURE.md. Render asks for `NVIDIA_API_KEY` and `ACCESS_CODE`.

**I. Test accounts.** None.

**J. Backend summary.** No Supabase, database or migrations.

**K. R2 summary.** Not applicable.

**L. Checklist.**
- [x] Browser tests pass against the Docker image
- [x] The server survives 60 visitors at once within 512 MB
- [x] No automatic accessibility violations
- [x] No owner secret in the website files
- [ ] CI green on GitHub
- [ ] Live test with real keys
- [ ] Deployed and checked by the owner

**M and N. Next.** ../HANDOFF.md, "Before sharing the site". For T-304 see PHASE_3.md, section N.
