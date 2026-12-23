# Test report

2026-12-22, updated 2026-12-23 with the Error panel, Conversation page, Audio page, model list and Any provider. **All provider replies below come from a stand-in. No real model has answered yet (T-304).**

| Check | Result |
| --- | --- |
| Back-end tests | 227 passed, 98% coverage |
| Front-end tests | 71 passed |
| Browser tests against the Docker image | 44 passed: 22 tests at 1280x800 and 390x844, Chromium |
| Accessibility | axe rules (WCAG 2.2 A and AA, best practice) on 19 screens and states at both sizes: no violations |
| Code quality | ruff, strict mypy, ESLint, Prettier and TypeScript clean |
| Security tools | Bandit clean; pip-audit and npm audit: no known vulnerabilities; gitleaks: only two made-up test keys |
| Workflow files | actionlint clean; first CI run on GitHub passed. The weekly scan and live-site check have not run there yet |
| Live-site check | Passes on a correct container, fails on a wrongly configured one |

## Load
60 visitors at the same moment, container held to 512 MB and 0.1 processor, our working assumption for Render's free plan. The stand-in replies in 0.15 seconds, so real answers take longer.

| Step | Middle | Slowest | Result |
| --- | --- | --- | --- |
| Open the page | 1.8 s | 2.0 s | all succeeded |
| Scan | 4.7 s | 4.8 s | all succeeded |
| Text | 2.8 s | 3.7 s | all succeeded |
| 4 MB photo | 24.9 s | 33.2 s | 42 succeeded, 18 told to try again in a minute |

Peak memory 334 MB. The server takes about 15 seconds to start, on top of Render's own wake-up time.

## Found and fixed in Phase 4
- 60 large photos at once used up the memory and stopped the server. Image requests now queue.
- The web server trusted forwarded addresses from local connections, which could have let a visitor avoid the limits.

## Not tested
Real providers, Render itself, Safari, Firefox, real phones and screen readers.

## Repeat the load test
Start `node frontend/e2e/stand-in.mjs`, run the image with the settings from `frontend/playwright.config.ts`, then use `scripts/load_test.py`.
