# Project specification

Keyscope is a web app where you paste an API key and a model name, see what that model can do, and try it.

**Problem:** checking a new key or model means wiring it into a project first.
**Users:** the owner and friends, up to 60 active. One role, *visitor*. A visitor who enters the access code can also use the judge and helper. There are no accounts.

**Journey:** landing > terms > key and model > scan > results > open a page > send > read output > (text only) analyze for a score.

## Requirements
Priority: M mandatory, I important.

| ID | P | Requirement and acceptance |
| --- | --- | --- |
| REQ-001 | M | Landing page matches the design, with truthful copy about what works today |
| REQ-002 | M | Terms must be accepted before a scan. Acceptance is remembered in the browser |
| REQ-003 | M | Key field with Show/Hide, model field, detected provider with manual override |
| REQ-004 | M | Scan runs only on a button press and can be cancelled |
| REQ-005 | M | Scan returns one status per page: Supported, Not supported, Needs a paid plan, Not yet verified, Coming later. Each non-supported status has a reason |
| REQ-006 | M | A scan never generates an image |
| REQ-007 | M | Not supported, paid-plan and coming-later pages stay visible, greyed and locked with the reason |
| REQ-008 | M | Not-yet-verified pages open behind a cost warning. A real run updates the status |
| REQ-009 | M | Text page: prompt in, answer and response time out, with Copy and Clear |
| REQ-010 | M | Image analysis: PNG, JPG or WEBP up to 4 MB plus a question; text answer. Drag and drop, name, size, Remove |
| REQ-011 | M | Image generation: prompt in, image out, with Download |
| REQ-012 | M | Analyze gives accuracy, clarity and follows-instructions scores out of 10, for text only and only on request |
| REQ-013 | M | The judge never receives the model or provider name |
| REQ-014 | M | Judge and typed helper questions need the access code; the server checks it |
| REQ-015 | M | Helper answers typed model questions and says answers may be out of date |
| REQ-016 | M | Visitor keys are never stored, logged or returned in any response |
| REQ-017 | M | The owner's NVIDIA key never reaches the browser |
| REQ-018 | M | Clear messages for: bad key, model not found, quota used up, paid plan needed, timeout, blocked content, provider down, judge failure, wrong code, too many requests |
| REQ-019 | M | Gemini and NVIDIA providers |
| REQ-020 | M | Per-minute limits, request size limits, strict input validation, security headers |
| REQ-021 | M | Works at desktop and mobile sizes with the 760px breakpoint |
| REQ-022 | I | Re-scan, change key and clear session from the workspace |
| REQ-023 | I | A "server is waking up" state with automatic retry of `/health` only |
| REQ-024 | I | Keyboard access, focus handling, labels; More sheet announces state and closes on Escape or outside click |
| REQ-025 | I | Browser Back moves between screens without losing the key |
| REQ-026 | M | GitHub Actions checks on every push, plus a weekly security scan |
| REQ-027 | M | One Docker image serves the site and API, ready for Render |
| REQ-028 | M | Conversation page: back-and-forth text chat that remembers earlier messages (owner, 2026-12-23) |
| REQ-029 | M | Error button above the input: requests, replies, status codes and times, never the key (owner, 2026-12-23) |
| REQ-030 | M | Audio page: a speech model says typed text; a text model answers questions about a recording (owner, 2026-12-23) |
| REQ-031 | M | Show my models: list the key's models by what they do, on request, without running any (owner, 2026-12-23) |
| REQ-032 | M | Any provider: test a key with a key, a model name and the provider's cURL example, without AI (owner, 2026-12-23) |
| REQ-033 | M | Any provider also reads Shell, Python, TypeScript and JavaScript examples (owner, 2026-12-23) |

## Out of scope for this release
Accounts, history, comparing keys, preset test cases, scoring media, video, PDF, tool use, more providers.

## Limits
Prompt 20,000 characters. Judge answer 40,000. Helper question 500. Model name 128.

## Open questions
None blocking. See Known risks in ARCHITECTURE.md for facts that need a live test.
