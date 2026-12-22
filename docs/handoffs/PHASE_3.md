# Phase 3 handoff: integration

**A. Phase.** 3, 2026-12-22. T-301 to T-303 complete. **T-304 (live test with real keys) is blocked**, so the phase is not fully closed.

**B. Completed.** 13 permanent browser journeys, each at desktop and mobile size, against the built site, the real back end and a stand-in provider. The server now stops provider calls when a visitor cancels.

**C. Verified.** Scan, text, image analysis (upload and drag and drop), image generation and download, judge, helper, NVIDIA models, paid-plan lock, failed scans, used-up quota, cancel, Back and Forward, refresh, waking a sleeping server, keyboard-only use.

**D. Test results.** Browser 26 passed. Back end 120 passed, 98% coverage. Front end 30 passed. Every browser test also fails on script errors, blocked content, requests to other sites or sideways scrolling.

**E. Security review.** Checked in the browser: key absent from storage, cookies and history; judge receives "[model]" instead of the exact name; a scan of an image model sends no generation request; provider calls are never repeated automatically.

**F. Issues.**
- **No real model has answered yet.** The secure key form is not available in this session.
- Found and fixed: a cancelled scan kept using the visitor's key for several seconds.
- NVIDIA image models: bad-key, unknown and retired replies confirmed live. The success format is unproven. FLUX.1 dev and schnell were retired on 2026-12-06.
- Default judge model not yet run with a real key.
- Pushing to GitHub is refused until the Claude GitHub App has access.

**G. Files.** `frontend/playwright.config.ts`, `frontend/e2e/` (`app.ts`, `journeys.spec.ts`, `stand-in.mjs`), `backend/app/routes.py` (`_while_connected`), `backend/tests/test_cancel.py`.

**H. Environment.** This session uses a cloud environment named `keyscope` that allows only the Gemini and NVIDIA hosts plus package registries. It holds no keys yet.

**I. Test accounts.** None.

**J. Backend summary.** No Supabase, database or migrations.

**K. R2 summary.** Not applicable.

**L. Checklist.**
- [x] Full journeys pass at both sizes with a stand-in
- [x] No fake data in the app
- [x] Cancel stops the server's work, checked by a test
- [ ] Gemini: real scan, text, image analysis and one image
- [ ] NVIDIA: real scan, text and one image
- [ ] Real judge score and helper answer

**M. Next.** T-304, then Phase 4 (T-401 to T-405).

**N. Context for a fresh session.** For T-304, start the back end with any correctly shaped dummy keys. The session's proxy replaces them with the saved network secrets. Test a small Gemini text model, one Gemini image model (this can cost money; ask first), and NVIDIA text, judge and helper. Record results in docs/TEST_REPORT.md. NVIDIA images need the key saved for ai.api.nvidia.com as well.

Commands, from `frontend/`: `npm run build`, then `npm run e2e`.
