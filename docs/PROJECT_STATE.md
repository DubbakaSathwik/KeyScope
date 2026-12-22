# Project state

- **Project:** Keyscope
- **Current phase:** 4 built and tested in the workspace. **Still open:** live test T-304 (needs keys) and the first GitHub run (needs push access)
- **Selections:** one Render service; no database, login or stored files; manual deploy (see DECISIONS.md)
- **Completed:** T-001, T-101 to T-108, T-201 to T-206; T-301 to T-303, T-401, T-403 to T-405; T-402 written but not yet run on GitHub
- **Not started:** T-304
- **Tests:** see TEST_REPORT.md. Real provider success not yet tested
- **CI on GitHub:** not yet run
- **Migrations:** not applicable
- **Next action:** push, watch CI, then T-304 as soon as the keys are saved
- **Last verified checkpoint:** Phase 4 browser tests against the Docker image, 2026-12-22

## Blockers and needs
| Need | For | Owner action |
| --- | --- | --- |
| Gemini and NVIDIA test keys | T-304 | Save as network secrets on the `keyscope` cloud environment, never in chat |
| Claude GitHub App on `DubbakaSathwik/KeyScope` | Pushing, T-402 | Install it |

## Workspace facts
Node 22, Python 3.13, uv and Chromium (Playwright 1.63.0) are installed. Pin Playwright to 1.63.0 here.
Gemini's API is reachable; a made-up key returns 400 `API_KEY_INVALID`, or 401 for the `AQ.` form.
Docker works after starting `dockerd` by hand, so the final image can be tested here.
