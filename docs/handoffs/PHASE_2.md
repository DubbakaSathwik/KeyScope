# Phase 2 handoff: front end

**A. Phase.** 2, complete 2026-12-22 (tasks T-201 to T-206). Most of T-301 and T-302 was also done, because building screens against the real API was simpler than faking replies.

**B. Completed.** All screens at both sizes: landing, terms, setup, scan, results, workspace, page not found. New states: scan failed, run failed, untried with cost warning, coming later, access code, server waking. Provider detection, model helper, judge, image download, cancel, browser Back, More sheet that closes on Escape or outside click. Login, demo unlocks and preview wording are gone.

**C. Verified.**
- 30 front-end tests, including: nothing is called before a button press; the key and code are never in browser storage; the judge never gets the model name; only `/health` is repeated.
- The built site was run in Chromium from the FastAPI server against a stand-in provider, at 1280x800 and 390x844: scan, all three tests, judge, download, Back. No script errors, no content-policy errors, no requests to other sites, no sideways scrolling.
- Screens compared by eye with the design screenshots.

**D. Test results.** Front end 30 passed. Back end 119 passed. Strict types, ESLint, Prettier and the static build are clean. npm audit found no known vulnerabilities.

**E. Security review.** The key and access code live in memory only. History state holds only screen and page names. Answers are shown as plain text, never as HTML. The built site contains no server setting names.

**F. Issues.**
- No real model has answered yet.
- The visual comparison was by eye, not pixel by pixel, since wording and some controls changed on purpose.
- Browser password managers may still offer to save the key, although the page asks them not to.
- Not checked: Safari, Firefox, a real phone, screen readers. An automated accessibility check is in Phase 4.
- The browser run was a temporary script. Permanent browser tests are T-303.
- First pushed to GitHub after this phase; CI does not exist until Phase 4.

**G. Files.** `frontend/src/components/App.tsx` (all state), `components/TestPage.tsx`, `screens/`, `lib/api.ts` (calls and waking), `lib/blind.ts`, `styles/app.css` (from the design), `styles/additions.css` (new pieces), `tests/`, `e2e/stand-in.mjs`.

**H. Environment.** The front end needs no variables.

**I. Test accounts.** None. The stand-in accepts any key without "bad" in it.

**J. Backend summary.** Unchanged since Phase 1. No Supabase, database or migrations.

**K. R2 summary.** Not applicable. No files are stored.

**L. Checklist.**
- [x] Every planned screen and state exists
- [x] Static build passes and is served by FastAPI
- [x] No fake data in the app
- [x] Key and code stay out of browser storage, checked by a test
- [ ] Permanent browser tests (Phase 3)
- [ ] Real Gemini and NVIDIA success (Phase 3)

**M. Next phase.** Phase 3: T-303 permanent browser tests at both sizes, then T-304 live tests with real keys.

**N. Context for a fresh session.** Read CLAUDE.md, PROJECT_STATE.md and DECISIONS.md. Use Playwright 1.63.0. Start `e2e/stand-in.mjs` (port 9009) and the back end with STATIC_DIR=../frontend/out, GEMINI_BASE_URL, NVIDIA_CHAT_BASE_URL and NVIDIA_IMAGE_BASE_URL pointing at it. Set TRUSTED_IP_HEADER and give each test its own address, or the 6-scans-a-minute limit stops the run. For T-304 the owner adds keys as environment credentials, never in chat, and allows ai.api.nvidia.com. Write docs/handoffs/PHASE_3.md, then stop.

Commands, from `frontend/`:
```
npm ci
npm test
npm run build
npm run dev      (with the back end running on port 8000)
```
