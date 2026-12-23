# Security

**Report a problem:** use "Report a vulnerability" in this repository's Security tab. Please do not open a public issue or include real keys.

## What is protected, and how
| Risk | Protection | Checked by |
| --- | --- | --- |
| A visitor's key leaks | Held in page memory; sent only to its own provider; never stored, logged or echoed | Back-end, front-end and browser tests |
| The owner's NVIDIA key leaks | Server setting only | The built website is searched for it on every push |
| Strangers use up the owner's key | Access code, 5 wrong tries a minute, 10 calls a minute each, 30 in total | Back-end tests |
| Visitors avoid limits with a made-up address | One configured header; forwarded addresses are otherwise ignored | `scripts/check_live.py`, after each deploy |
| The server is used to reach other sites | Gemini and NVIDIA addresses are fixed; Any provider reaches only public https sites, at the exact address that was checked; redirects are not followed | Back-end tests |
| An answer tricks the judge | Answer marked as data; reply must match a strict format; no model name sent | Back-end tests |
| Script injection | Answers shown as plain text; strict content policy | Browser tests fail on any blocked content |
| Large uploads crash the server | 4 MB image limit, 4 image requests at once, 60-second upload limit | Load test |

## Accepted limits
- Anyone with the access code can share it. Change `ACCESS_CODE` in Render to cancel it.
- Limits live in memory and reset when the server restarts.
- A determined attacker with many addresses can keep the image pages busy.
- The site's content policy allows inline styles, which Next.js and the design use. Inline scripts are allowed only by exact hash.
- Prompts go to the provider the visitor chose. With Any provider, the key goes to the address in the pasted example, which is shown before sending. Judged text and helper questions go to NVIDIA. Their terms apply.

## If a key leaks
Cancel it with the provider first, then create a new one and update it in Render.
