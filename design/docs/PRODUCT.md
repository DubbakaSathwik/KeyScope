# Keyscope product notes

## Flow
Landing > Google sign-in > accept terms > paste key and model name > scan > only supported pages unlock (locked ones greyed with the reason) > send input, read output > for text only, press Analyze for a score. Changing the key or pressing Re-scan scans again.

## Rules
- No API call runs unless the user presses a button.
- One key and one model per scan.
- Scoring is text only, on request. The judge is blind: never send it the model or provider name; shuffle answers when comparing.
- The judge key (NVIDIA) lives only in a server environment variable.
- A tester's key stays in the browser session, never saved or logged. Where a provider blocks browser calls, the server passes through and keeps nothing.
- Terms state that users test at their own risk, including the pass-through.
- Daily per-user limit on judge calls.
- A scan uses model details and tiny text probes. Image and video generation stay "Not yet verified" until run, to avoid cost.
- Read free or paid from provider error messages.
- The model helper says its answer may be out of date.

## Stack (proposed)
React front end, FastAPI (Python) back end, Clerk sign-in. A database such as MongoDB Atlas only when history is added.
Hosting: Render or Netlify, not decided. Netlify would need the Python back end hosted elsewhere. Do not deploy until the owner decides.

## MVP and build order
1. Sign-in and terms
2. Key entry and scan (Gemini and NVIDIA first)
3. Text page and scoring
4. Image analysis and image generation
5. Model helper and mobile polish

Done when a friend can sign in, scan a key, run a test and get a score without help.

## Later
Video, audio, PDF and tool use pages; comparison of several keys; saved history; 10-15 preset test cases; scoring for other media; more providers.

Note: the landing page FAQ and security copy describe the planned product. Keep them true as you build.
