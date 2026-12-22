# Implementation plan

Work stops at the end of each phase for the owner's go-ahead.

| Task | Work | Requirements | Needs | Check |
| --- | --- | --- | --- | --- |
| **Phase 0** | | | | |
| T-001 | Specification, matrix, architecture, decisions, state | all | | Every requirement is in the matrix and this plan |
| **Phase 1: backend** | | | | |
| T-101 | Project setup, settings, error format, `/health` | REQ-018 | T-001 | Lint, types, tests |
| T-102 | Limits, body size, headers, safe logging | REQ-016, REQ-020 | T-101 | Limit and leak tests |
| T-103 | Gemini provider | REQ-019 | T-101 | Recorded replies plus live bad-key call |
| T-104 | NVIDIA provider | REQ-019 | T-101 | Recorded replies |
| T-105 | Scan | REQ-004, REQ-005, REQ-006 | T-103, T-104 | Every status; no image call |
| T-106 | Text, vision and image tests | REQ-009, REQ-010, REQ-011 | T-103, T-104 | Success and every error |
| T-107 | Access code, judge, helper | REQ-012, REQ-013, REQ-014, REQ-015, REQ-017 | T-104 | Blindness, bad JSON, wrong code |
| T-108 | Serve static files | REQ-027 | T-101 | Path traversal and fallback tests |
| **Phase 2: front end** | | | | |
| T-201 | Next.js export, tokens, fonts, styles, icons | REQ-021 | T-001 | Build |
| T-202 | Landing and terms | REQ-001, REQ-002 | T-201 | Screenshots against design |
| T-203 | Setup, provider choice, helper | REQ-003, REQ-015 | T-201 | Component tests |
| T-204 | Scan and results | REQ-004, REQ-005 | T-201 | Component tests |
| T-205 | Workspace, locking, warnings, More sheet | REQ-007, REQ-008, REQ-022, REQ-024 | T-201 | Screenshots, keyboard |
| T-206 | Error, waking and access-code states | REQ-014, REQ-018, REQ-023 | T-201 | Component tests |
| **Phase 3: integration** | | | | |
| T-301 | Typed API client, cancel, Back button | REQ-004, REQ-025 | Phases 1, 2 | Browser tests |
| T-302 | Real results drive locking | REQ-005, REQ-007, REQ-008 | T-301 | Browser tests |
| T-303 | Full journeys against a stand-in provider | REQ-009, REQ-010, REQ-011, REQ-012 | T-302 | Desktop and mobile |
| T-304 | Live test with real Gemini and NVIDIA keys | REQ-019 | T-303, owner keys | Recorded in TEST_REPORT.md |
| **Phase 4: verify and hand off** | | | | |
| T-401 | Dockerfile and container test | REQ-027 | Phase 3 | Journeys pass against the image |
| T-402 | CI, weekly scan, Dependabot | REQ-026 | Phase 3 | Workflow lint, real GitHub run |
| T-403 | Security review | REQ-013, REQ-016, REQ-017, REQ-020 | T-401 | SECURITY.md |
| T-404 | Visual, accessibility and load checks | REQ-021, REQ-024 | T-401 | TEST_REPORT.md |
| T-405 | README, SECURITY, TEST_REPORT, DEPLOYMENT, HANDOFF | all | T-404 | A new person can follow them |

## Phase gates
1. **Backend:** all endpoints tested, every error code covered, lint and types clean, no key in logs or replies.
2. **Front end:** every screen and state built, static build passes, screenshots match apart from recorded decisions.
3. **Integration:** scan, test and score work end to end with no fake production data.
4. **Final:** all checks pass and are truthfully reported; the owner can deploy from the guide.
