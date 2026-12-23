# Architecture

```
Browser (static Next.js app, key held in memory)
   |  same origin, HTTPS
Render web service (one Docker container, one worker)
   |- /            static files from the Next.js export
   |- /health      status only
   |- /api/v1/*    FastAPI
          |- Gemini   generativelanguage.googleapis.com
          |- NVIDIA   integrate.api.nvidia.com (chat), ai.api.nvidia.com (images)
```
No database, login or file storage. Provider hosts are fixed in server settings; a visitor can never supply a URL.

## Folders
```
backend/app/       main, config, errors, security (limits, headers), schemas
backend/app/providers/   base, gemini, nvidia
backend/app/services/    scan, judge, helper
backend/tests/
frontend/src/      app, components, screens, lib (api client, state), styles, fonts
frontend/e2e/      Playwright, with a stand-in provider server
Dockerfile         builds the front end, then the Python image
.github/workflows/ ci.yml, security-scheduled.yml
design/            visual reference, read only
```

## API
POST bodies are JSON and reject unknown fields. The visitor key travels in the body as a secret type.

| Endpoint | Request | Response |
| --- | --- | --- |
| `GET /health` | | `{status}` |
| `POST /api/v1/scan` | provider, api_key, model | provider, model, display_name, capabilities[{id, status, reason}] |
| `POST /api/v1/test/text` | provider, api_key, model, prompt | text, elapsed_ms, truncated |
| `POST /api/v1/test/chat` | provider, api_key, model, messages[{role: user or model, text}] | text, elapsed_ms, truncated |
| `POST /api/v1/test/vision` | + image_base64, mime_type | text, elapsed_ms, truncated |
| `POST /api/v1/test/image` | provider, api_key, model, prompt | image_base64, mime_type, elapsed_ms |
| `POST /api/v1/test/speech` | provider, api_key, model, prompt (up to 1,000 characters), voice | audio_base64, mime_type, elapsed_ms |
| `POST /api/v1/test/listen` | provider, api_key, model, prompt, audio_base64, mime_type | text, elapsed_ms, truncated |
| `POST /api/v1/models` | provider, api_key | models[{id, name, kind: text, image, speech or other}] |
| `POST /api/v1/test/any` | api_key, method, url, headers, body, with `KEYSCOPE_KEY_HERE` where the key goes | verdict: works, refused, no_quota or unclear; message, status, text, media_base64, mime_type, links, elapsed_ms |
| `POST /api/v1/access` | header `X-Access-Code` | `{ok}` |
| `POST /api/v1/judge` | header `X-Access-Code`; question, answer | scores[{name, value}], comment |
| `POST /api/v1/helper` | header `X-Access-Code`; question | answer |

Capability ids: `text, chat, vision, imagegen, videogen, videoan, audio, pdf, tools`.
Status values: `supported, not_supported, needs_paid_plan, not_verified, coming_later`.

Scan and test replies, and their errors, also carry `calls`: one entry per provider call with method, url, sent, status, reply and elapsed_ms. The Error panel shows these. Judge and helper calls use the owner's key, so theirs are never listed.

Errors always look like `{"error": {"code", "message"}, "calls": []}`:

| Code | HTTP | Meaning |
| --- | --- | --- |
| invalid_request | 422 | Bad input. The input is never echoed |
| too_large | 413 | Body over 384 KB, or 6 MB on the image endpoints |
| invalid_key | 400 | Provider refused the visitor's key |
| model_not_found | 404 | Provider does not know the model |
| unsupported | 400 | Model cannot do this |
| needs_paid_plan | 402 | Provider says billing is required |
| quota_exceeded | 429 | Visitor's provider quota is used up |
| rate_limited | 429 | Our own limit |
| content_blocked | 422 | Provider safety block |
| provider_timeout | 504 | No reply in time |
| provider_error | 502 | Any other provider failure |
| access_denied | 403 | Missing or wrong access code |
| judge_unavailable | 503 | NVIDIA_API_KEY or ACCESS_CODE not set |
| judge_failed | 502 | Judge reply unusable, or owner key failed |
| not_found | 404 | Unknown address |
| internal | 500 | Unexpected; details stay in server logs |

## Scan
1. Validate the model name (letters, digits, `. _ : / @ -`, no `..`).
2. Fetch model details. This also tests the Gemini key.
3. If the model is an image generator, skip probes and mark image generation `not_verified`. A text probe could create a billable image.
4. Otherwise send one tiny text probe, then one tiny picture probe.
5. A temporary failure on the picture probe gives `not_verified`, not `not_supported`.

Gemini's Model resource has no input or output types (checked in the live v1beta description, revision 20261222), so step 4 is needed. NVIDIA's model list does not prove a key works, so the text probe does that. For NVIDIA image models the key is checked only when an image is run, and the reason text says so.

Provider detection: `nvapi-` is NVIDIA; `AIza` and `AQ.` are Gemini; anything else asks the visitor to choose.

If the visitor cancels or leaves, the server stops the provider call too, so no further checks run on their key. A request the provider has already received may still be billed.

## Limits per minute
Scan 6, tests 20, judge plus helper 10, wrong codes 5, all API calls 60, per visitor. Judge plus helper also has a cap of 30 across all visitors, so a faked address cannot drain the owner's key. The visitor address comes from one configured trusted header.
Timeouts: scan probe 20 s, text 60 s, image 120 s.

## Front end
One page with a `screen` state, as in the design. Browser Back uses history state containing only the screen name and page id.
Static export only: no server actions, route handlers or middleware.
Tailwind supplies design tokens and utilities; the design's `app.css` classes are kept in the components layer, without Tailwind's reset, so the result stays faithful.

States added to the design, using existing components:
| State | Treatment |
| --- | --- |
| Error in output | Stage with heading, plain message and Try again |
| Scan failed | Setup screen with a note naming the problem and the field to fix |
| Not yet verified | Note with cost warning and "Try it" |
| Coming later | Existing locked page with its own reason |
| Access code | Card with a password field, shown at first use of the judge or helper |
| Server waking | Slim note near the bottom; `/health` retried with growing waits before a call that follows a long pause |

## Environment variables (all server only)
| Name | Required | Purpose |
| --- | --- | --- |
| NVIDIA_API_KEY | For judge and helper | Owner's key |
| ACCESS_CODE | For judge and helper | Shared code, 12 or more characters |
| JUDGE_MODEL, HELPER_MODEL | No | NVIDIA model ids |
| TRUSTED_IP_HEADER | On Render | Header that carries the visitor address |
| APP_ENV | No | `production` turns off API docs |
| PORT | Set by Render | Port to listen on |
Without the first two, scanning and testing still work and the judge reports itself unavailable. The browser needs no variables.

## Security
Same-origin only, no CORS. Content Security Policy with script hashes, no framing, no referrer. Constant-time code comparison. Generic validation errors. HTTP client logging reduced so keys never appear. The main message is always our own wording. The provider's exact reply appears only in the Error panel, shortened, as plain text and with the visitor's key removed.

## Capacity
Work is mostly waiting on providers, so one small instance suits 60 users. Images are the memory risk, so only 4 image requests run at once (2 per visitor); the rest wait up to 30 seconds. See TEST_REPORT.md. Upgrade path: a paid Render instance, no code change. More than one instance would need shared rate limits.
Free Render services sleep after about 15 idle minutes, so the first visitor waits about a minute.

## Known risks
| Risk | Plan |
| --- | --- |
| NVIDIA image reply format known only from search summaries | Address and bad-key (403), unknown (404) and retired (410) replies seen live. FLUX.1 dev and schnell ended 2026-12-06; `black-forest-labs/flux.2-klein-4b` and `stabilityai/stable-diffusion-3-medium` answered on 2026-12-22. A success needs a real key |
| NVIDIA error codes partly confirmed | Seen live: bad key 403, unknown model 404 (plain text), retired model 410 even with a bad key, so treat 410 as model_not_found with a "retired" message. Paid-plan and quota codes still need Phase 3 |
| Default judge model may be retired | `meta/llama-3.3-70b-instruct` was retired 2026-08-26. Start with `nvidia/nemotron-3-ultra-550b-a55b` (listed 2026-12-22, not yet run with a real key) |
| Access code can be shared onward | Change it in Render; per-minute caps limit damage |
