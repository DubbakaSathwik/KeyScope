# Project state

- **Project:** Keyscope
- **Current phase:** 4 built and tested in the workspace. **Still open:** live test T-304, which the owner is running locally with their own keys
- **Selections:** one Render service; no database, login or stored files; manual deploy (see DECISIONS.md)
- **Completed:** T-001, T-101 to T-108, T-201 to T-206; T-301 to T-303, T-401 to T-405
- **Not started:** T-304
- **Tests:** see TEST_REPORT.md. Real provider success not yet tested
- **CI on GitHub:** first run passed on 2026-12-22 (backend, frontend, repository, image)
- **Migrations:** not applicable
- **Next action:** fix anything the owner finds in T-304
- **Last verified checkpoint:** Phase 4 browser tests against the Docker image, 2026-12-22

## Blockers and needs
| Need | For | Owner action |
| --- | --- | --- |
| Gemini and NVIDIA test keys | T-304 | Owner tests locally: NVIDIA key in `backend/.env`, visitor keys pasted into the page |

## Workspace facts
Node 22, Python 3.13, uv and Chromium (Playwright 1.63.0) are installed. Pin Playwright to 1.63.0 here.
Gemini's API is reachable; a made-up key returns 400 `API_KEY_INVALID`, or 401 for the `AQ.` form.
Docker works after starting `dockerd` by hand, so the final image can be tested here.
