# Decisions

Newest wins. Owner decisions override the original product document and master prompt.

## Deployment selections (2026-12-22)
| Gate item | Selection | Source |
| --- | --- | --- |
| Backend host | Render (A1) | Owner |
| Front-end host | The same Render service. Replaces Netlify (B1) | Owner, later message |
| Database | None. Browser storage only, for harmless values | Owner |
| Sign-in | None (E4). No admin area exists, so no Firebase at all | Owner |
| File uploads | None stored (D1). Images for analysis pass through memory | Owner |
| Active users | Up to 60 | Default |
| Repository | GitHub `DubbakaSathwik/KeyScope`, public | Owner, later message |
| Deploy mode | Checks only, owner deploys by hand (F2) | Owner |

## Product and architecture
| ID | Decision | Reason |
| --- | --- | --- |
| D-01 | One Docker web service: FastAPI serves the API and the Next.js static export | One site, one link; no CORS needed |
| D-02 | Judge and helper need a shared access code, checked by the server | Without login, strangers could use up the owner's NVIDIA quota |
| D-03 | No daily limit. Per-minute limits only, held in server memory | Owner declined a daily limit; there is no database |
| D-04 | Visitor API key and access code live in page memory only, never local or session storage | Product rule: never saved. A refresh clears them |
| D-05 | Local storage holds only terms acceptance and last provider and model name | Harmless and convenient |
| D-06 | All provider calls go through our server | One code path and one error format for both providers. The terms must say so plainly |
| D-07 | Pages with status "Not yet verified" open, with a cost warning and "Try it" | Otherwise image generation could never unlock |
| D-08 | Provider is detected from the key, with a manual choice as backup | The design has no provider field and key prefixes can change |
| D-09 | Video, audio, PDF and tool use show "Coming later" | Outside the first release, but kept visible as designed |
| D-10 | The judge scores one answer. No shuffling | Shuffling matters only when comparing several answers |
| D-11 | Exact model name is replaced with "[model]" before text goes to the judge | Keeps the judge blind. An answer may still name its maker by itself; known limit |
| D-12 | Helper keeps the 3 written answers without a code; typed questions need the code | Written answers cost nothing |
| D-13 | Judge and helper model names are environment variables | Hosted models get retired |
| D-14 | Imagen `:predict` is not supported. Gemini image models use `generateContent` | Google has shut down Imagen on the Gemini API |
| D-15 | The app's #666666 is used for quiet text, not the document's #6B6B6B | The design handoff says the app is authoritative |
| D-16 | Demo unlocks, login screen, sign-out and preview wording are removed. "Sign out" becomes "Clear session" | No login; no simulated features in the product |
| D-17 | `/health` is checked before a call that follows 10 quiet minutes, not on page load | The page and API share one server, so a loaded page means it is awake. Only `/health` is repeated, never a provider call |
| D-18 | TypeScript stays on 6.0.x | eslint-config-next 16.5.3 requires TypeScript below 6.1 |
| D-19 | Semgrep instead of CodeQL | CodeQL on private repositories needs a paid GitHub product (recheck in Phase 4) |
| D-20 | The third mobile tab is "Create" (image generation) instead of PDF | PDF is coming later; image generation works now |
| D-21 | The scan bar shows time passing, not steps | The server sends one reply at the end, so step messages would be invented |
| D-22 | API types are generated from the back end (`npm run types:api`) | Keeps both sides in step |
| D-23 | Image requests queue: 4 at once, 2 per visitor | 60 large photos at once stopped a 512 MB server |
| D-24 | `cf-connecting-ip` carries the visitor address on Render | Expected from Render's Cloudflare edge, **not confirmed**. `scripts/check_live.py` tests it after deploying |
| D-25 | CodeQL instead of Semgrep, weekly | Built into GitHub and free while the repository is public |
| D-26 | An Error button above the input shows each request, the provider's reply, status codes and times | Owner's request. Keys are removed on the server; the log lives in page memory only |
| D-27 | Speech and music models do not open the text page | Found in the owner's live test: `gemini-3.8-flash-tts` replies with audio only |
| D-28 | Conversation is its own page, open whenever text is. Up to 20 earlier exchanges or 60,000 characters go with each message; the oldest are left out first, with a note | Owner's request. The server keeps nothing, so the browser sends the history each time |
| D-29 | Audio works with Gemini only. Models with `tts` in the name speak; other text models are checked with one second of silence. A scan never makes speech. Text to speak is limited to 1,000 characters, and recordings to 4 MB | Owner's request. Speech costs money, and long speech would use up the free server's memory |
| D-30 | Gemini sends raw sound, so the server adds a WAV header. The older `prebuiltVoiceConfig` field is used because Google says it works for both old and new speech models | Browsers cannot play raw sound |
| D-31 | Model kinds in the list are guessed from names. The scan decides what really works. NVIDIA shows its list to anyone and leaves image models out | Providers do not say what each model makes |
| D-32 | Any provider is open to all visitors, with no access code. The cURL example is read in the browser by ordinary code and never run. JSON examples only: no forms, files or user names | Owner's decision: visitors use free keys at their own risk |
| D-33 | The server calls only public https sites on port 443, at the exact IPv4 address it checked, with the certificate checked against the name. No redirects, no kept cookies or connections, and replies up to 8 MB | A visitor chooses the address, so it could otherwise be used to reach private systems |
| D-34 | The result comes from the status code and a few common words. A plain GET is never called working | Providers report bad keys in different ways |
| D-35 | Python, TypeScript and JavaScript are read as text by `frontend/src/lib/code.ts` and never run. It understands plain values, variables, simple functions, web calls (fetch, axios, requests, httpx) and common libraries whose address is known (OpenAI and compatible ones, Anthropic, Gemini, Cloudflare `env.AI.run`, Replicate). Anything it cannot read stops with a message instead of a guess | Owner's request. Running pasted code would let anyone control the server or page |

## Assumptions
- The access code is long (at least 12 characters) and the owner changes it if it leaks.
- Visitors enter an exact provider model name.
- One Render instance with one worker, so in-memory rate limits are accurate.
