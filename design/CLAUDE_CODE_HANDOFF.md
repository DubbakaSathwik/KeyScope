# Keyscope: Claude Code handoff

A web app to check an API key and a model: scan, see what it supports, try it, and get a blind score on text answers.
This package is the **final clickable design**, rebuilt as plain files. Product rules are in `docs/PRODUCT.md`.

## Run it
Open `index.html` in a browser. No build step, install or network needed.

## Structure
| Path | What it holds |
| --- | --- |
| `index.html` | Entry point; script order matters |
| `css/app.css` | All component, layout, animation and responsive rules (prototype CSS, one unused rule removed) |
| `css/fonts.css`, `fonts/` | Self-hosted Inter, Space Grotesk, JetBrains Mono |
| `js/logic.js` | All state, sample data and behaviour (prototype CSS, one unused rule removed) |
| `js/screens/*.js` | One file per screen, as `React.createElement` calls |
| `js/icons.js` | Every icon and illustration as a component |
| `js/runtime.js`, `js/main.js` | Small host that renders the screens from state |
| `vendor/` | React 18.3.1 production builds (MIT) |
| `assets/` | Logo, icons and illustration as standalone SVGs |
| `design-system/` | Tokens and component reference |
| `screenshots/` | Reference images of each state at 1280x800 and 390x844 (full page unless a transient state) |

The `.js` screen files were generated from the design template. For production, port them to JSX components; keep class names and markup so `app.css` keeps working.

## Screens
State lives in one object; `screen` selects the view. There are no URLs or browser history yet.

| `screen` | File | Contents and states | Screenshots |
| --- | --- | --- | --- |
| `landing` | landing.js | Header with section links, hero with animated logo, How it works toggle, 3 steps, Why Keyscope, 8 capability cards (`#features`), key handling (`#security`), About me (`#about`), FAQ accordion (`#faq`), call to action, footer | 01-03 |
| `login` | login.js | Demo "Continue with Google" | 04 |
| `terms` | terms.js | Checkbox; Continue disabled until ticked | 05-06 |
| `setup` | setup.js | Key field with Show/Hide, model field, Scan, model helper with 3 questions, validation toast | 07-09 |
| `scan` | scan.js | Progress bar, 4 step messages, Cancel | 10 |
| `results` | results.js | 8 capability statuses, Open test pages, Re-scan, demo unlock toggle | 11-12 |
| `work` | workspace.js | Sidebar or bottom tabs, input and output panels, locked state, More sheet | 13-34 |
| (any) | toast.js | Short message at top, 1.8 s | 08 |

### Test pages (inside `work`)
| Id | Page | Sample scan | File input | Output |
| --- | --- | --- | --- | --- |
| text | Text and research | Supported | none | Text; "Analyze with judge key" shows 3 score bars |
| vision | Image analysis | Supported | png, jpg, jpeg, webp | Text |
| imagegen | Image generation | Not supported | none | Paper boat drawing |
| videogen | Video generation | Needs paid plan | none | Play/Pause and progress |
| videoan | Video analysis | Not supported | mp4, mov, webm | Text |
| audio | Audio | Not yet verified | mp3, wav, m4a | Play/Pause and progress |
| pdf | PDF | Supported | pdf | Text |
| tools | Tool use | Supported | none | Tool call text |

## Screen sizes and breakpoints
There is **one breakpoint**: `max-width: 760px`. Both sizes run the same code; the layout changes are deliberate, so keep both.

| Size | Design viewport | Applies at |
| --- | --- | --- |
| Desktop | 1280 x 800 | 761px and wider |
| Mobile | 390 x 844 | 760px and narrower |
| Tablet | No separate design | Follows the two rules above |

| Element | Desktop | Mobile |
| --- | --- | --- |
| Landing header links | Shown | Hidden (no replacement menu) |
| h1 / hero heading | 44px / 76px | 32px / 46px |
| Section h2 / padding | 34px / 64px 6% | 26px / 44px 24px |
| Hero | Text and logo side by side, padding 72px 6% | Stacked, padding 40px 24px |
| Workspace sidebar (248px) | Shown | Hidden |
| Bottom tab bar (Text, Image, PDF, More) | Hidden | Fixed at bottom |
| More sheet (all pages, re-scan, change key, sign out) | Not reachable | Opens from More |
| Input and output | Two columns, panes at least 420px tall | One column, input first |
| Main padding | 28px 32px | 20px 16px 100px |

Also fluid at any width: card grids use `auto-fit` (minimum 230px or 240px), and hero and setup columns wrap below a 320px basis each. The workspace page heading is set inline to 32px at both sizes.

## Components
Brand button, pill buttons (`.b`, `.b.g`, `.t`), card (`.c`), text field (`.in`), sidebar item (`.nav`, `.on`), tab bar (`.tabs`), sheet (`.sheet`), toast, capability row (`.row`), output stage (`.stage`), file picker (`.pick`, `.over`), file chip (`.chip`), note (`.note`), avatar (`.av`), accordion (`details`), progress bar (`.bar`), spinner (`.spin`). Details in `design-system/DESIGN_SYSTEM.md`.

## Interactions
- Scan needs a non-empty key and model, else a toast. It runs 20 steps of 130ms, then shows results.
- Send needs a prompt or a file, else a toast. Busy for 1.1s, then a sample reply.
- "Use a sample" fills the prompt. Copy uses the clipboard and reports success or failure. Clear resets the page.
- Files: click or drag and drop; wrong extension shows a toast; chip shows name, size and Remove.
- Video and audio playback is a timer: 4% every 200ms.
- Switching page clears prompt, file and result. Sign out clears key, model, consent and unlock.
- Demo unlock ("Unlock all for demo", "Preview it in demo") is for the prototype only. Remove it in the product.
- Motion: `rise` (entry), `draw` (logo and boat strokes), `spin`, hover lifts. `prefers-reduced-motion` turns all of it off.

## Assets
| File | Used in |
| --- | --- |
| assets/icons/logo-mark.svg | Headers, sidebar (30px); hero (260px, animated); login (64px) and scan (72px), animated; locked page (56px) |
| assets/icons/icon-upload.svg | File picker |
| assets/icons/icon-file.svg | File chip |
| assets/illustrations/paper-boat.svg | Image generation result |
| assets/logo/keyscope-logo.svg | Brand lockup file (the app draws mark plus live text instead) |
| assets/logo/keyscope-icon.svg | App icon file; not linked as a favicon in the design |

The app renders inline copies from `js/icons.js`. The "+" on FAQ rows and the spinner are pure CSS. There are no raster images.

## Changes since the first implementation
1. First round: documents and static desktop and mobile preview boards in black and white.
2. Redesigned to be more minimal, with premium animations.
3. Built as a full interactive front end: every page and button works; logo finalised.
4. Added landing content (Why Keyscope, features, security, About me, FAQ, footer credit), more explanation on every screen, and the designed drag-and-drop file picker with file chip.

**Superseded and left out on purpose:** the static boards (Landing, Setup, Main, MobileLanding, MobileScan, MobileTest) were not updated in the later rounds. Do not use them. The logo and colours board drew the mark with slightly different corners and stroke (radius 6, width 2); the app and logo files use radius 8, width 1.8.

## Not built / cannot be exported
- No back end, Clerk sign-in, real model calls, judge, rate limit, storage or routing.
- No tablet layout, dark mode, favicon or error pages were designed.
- Fonts are the same families and weights as the prototype's Google Fonts, supplied here as local Latin and Latin Extended files.
- Small accessibility gaps to fix when building: the More button does not announce open or closed, and the sheet does not close on Escape or outside click.

## Verification done
Compared with the original prototype in headless Chromium, motion reduced: 33 desktop and 34 mobile states, matching pixel for pixel except slight edge smoothing on the rotated FAQ "+" in one state, which varies between runs. Also checked: opens from disk with no network requests, breakpoint at 760/761px, drag and drop with right and wrong file types. Not checked: Safari, Firefox or a real phone; animation timing was not compared frame by frame.
