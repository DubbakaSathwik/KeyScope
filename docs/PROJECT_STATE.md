# Project state

- **Project:** Keyscope
- **Current phase:** 2 complete. Waiting for the owner before Phase 3
- **Selections:** one Render service; no database, login or stored files; manual deploy (see DECISIONS.md)
- **Completed:** T-001, T-101 to T-108, T-201 to T-206; most of T-301 and T-302
- **Not started:** T-303 onward
- **Tests:** backend 119 passed, 98% coverage. Front end 30 passed. Real provider success not yet tested (needs keys)
- **CI on GitHub:** not yet run
- **Migrations:** not applicable
- **Next action:** T-303 when the owner says to start Phase 3
- **Last verified checkpoint:** Phase 2 front end, 2026-12-22

## Blockers and needs
| Need | For | Owner action |
| --- | --- | --- |
| NVIDIA image host `ai.api.nvidia.com` reachable | T-304, NVIDIA images only | Allow the host when asked |
| Gemini and NVIDIA test keys | T-304 | Add as environment credentials, never in chat |
| Claude GitHub App on `DubbakaSathwik/KeyScope` | Pushing, T-402 | Install it |

## Workspace facts
Node 22, Python 3.13, uv and Chromium (Playwright 1.63.0) are installed. Pin Playwright to 1.63.0 here.
Gemini's API is reachable; a made-up key returns 400 `API_KEY_INVALID`, or 401 for the `AQ.` form.
Docker works after starting `dockerd` by hand, so the final image can be tested here.
