# Keyscope

Read docs/PROJECT_STATE.md first, then the newest file in docs/handoffs/.

- Work one phase at a time. At the end of each phase write docs/handoffs/PHASE_N.md and wait for the owner.
- design/ is the visual reference: match it, except where docs/DECISIONS.md says otherwise. Do not edit it.
- No provider call may run unless the user presses a button.
- Never store, log or echo a visitor's API key or the access code.
- NVIDIA_API_KEY and ACCESS_CODE are server environment variables only. Never ship them to the browser.
- The judge never receives the model or provider name.
- Do not deploy. The owner deploys to Render by hand.
