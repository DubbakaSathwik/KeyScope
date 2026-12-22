# Project handoff

Keyscope is built and tested against a stand-in provider. It is **not deployed**, and no real model has answered yet.

## Before sharing the site
1. Give the Claude GitHub App access to `KeyScope`, or push the code yourself.
2. See the first CI run pass on GitHub.
3. Pass the live test (T-304) with real Gemini and NVIDIA keys.
4. Deploy and check, following [DEPLOYMENT.md](DEPLOYMENT.md).
5. Try the site in Safari and on a phone.

## Where things are
| Need | Look in |
| --- | --- |
| Current state and blockers | PROJECT_STATE.md |
| Why it is built this way | DECISIONS.md |
| API, limits, settings | ARCHITECTURE.md |
| What was tested | TEST_REPORT.md |
| Each phase | handoffs/ |

## Looking after it
- **Weekly:** GitHub runs a security scan. Dependabot suggests updates as pull requests; merge them when CI is green.
- **When NVIDIA retires the judge model:** change `JUDGE_MODEL` and `HELPER_MODEL` in Render.
- **Adding a provider:** follow `backend/app/providers/gemini.py`, register it in `main.py`, then add it to `schemas.py` and `frontend/src/lib/provider.ts`.
- **Adding video, audio, PDF or tools:** these pages exist and say "Coming later". Start in `backend/app/services/scan.py` and `frontend/src/lib/capabilities.ts`.
