# Project state

- **Project:** Keyscope
- **Current phase:** 3 built and tested with a stand-in; **live test T-304 is blocked** until two keys are saved
- **Selections:** one Render service; no database, login or stored files; manual deploy (see DECISIONS.md)
- **Completed:** T-001, T-101 to T-108, T-201 to T-206; T-301 to T-303
- **Not started:** T-304, then T-401 onward
- **Tests:** backend 120 passed, 98% coverage. Front end 30 passed. Browser 26 passed (13 journeys, 2 sizes). Real provider success not yet tested (needs keys)
- **CI on GitHub:** not yet run
- **Migrations:** not applicable
- **Next action:** T-304 as soon as the keys are saved
- **Last verified checkpoint:** Phase 3 stand-in journeys, 2026-12-22

## Blockers and needs
| Need | For | Owner action |
| --- | --- | --- |
| Gemini and NVIDIA test keys | T-304 | Save as network secrets on the `keyscope` cloud environment, never in chat |
| Claude GitHub App on `DubbakaSathwik/KeyScope` | Pushing, T-402 | Install it |

## Workspace facts
Node 22, Python 3.13, uv and Chromium (Playwright 1.63.0) are installed. Pin Playwright to 1.63.0 here.
Gemini's API is reachable; a made-up key returns 400 `API_KEY_INVALID`, or 401 for the `AQ.` form.
Docker works after starting `dockerd` by hand, so the final image can be tested here.
