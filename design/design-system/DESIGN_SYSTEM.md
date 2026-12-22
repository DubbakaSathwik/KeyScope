# Keyscope design system
Black, white and grey. Thin borders, generous space, no gradients. `css/app.css` is authoritative.

## Colour
| Token | Value | Use |
| --- | --- | --- |
| ink | #0A0A0A | Text, primary buttons, active item, tab bar |
| paper | #FFFFFF | Background, cards |
| faint | #FAFAFA | Sidebar, helper card, security section, picker |
| panel | #F5F5F5 | Output stage, notes, link hover |
| picker-over | #F0F0F0 | Drag over |
| line-soft | #EEEEEE | Dividers, progress track, nav hover |
| line | #E5E5E5 | Card borders |
| line-strong | #DDDDDD | Fields, secondary buttons, sheet |
| dash | #BBBBBB | File picker dashed border; text on dark section |
| quiet | #666666 | Secondary text (the early board said #6B6B6B; the app uses #666) |

## Type
- Headings: Space Grotesk 500, letter-spacing -0.025em. Lockup file and board use 600.
- Body: Inter 14px/1.5; 400, 500, 600 (bold).
- Labels: JetBrains Mono 400, 12px (`.m`).
- Sizes: hero 76/46, h1 44/32, section h2 34/26, inline 15-30px on cards and pages.

## Shape, space, elevation
- Radius: 999px buttons and pills; 20px cards and sheet; 18px picker; 16px notes, stage, chip; 14px fields and icon tile.
- Touch targets: 44px minimum; main buttons 46px; fields 48px.
- Common gaps: 4, 8, 12, 14, 16, 20, 28, 32px. Page side padding 6%.
- Shadows: button hover `0 10px 24px rgba(10,10,10,.15)`; sheet `0 20px 50px rgba(0,0,0,.14)`.
- Focus: fields 2px ink outline, 1px offset; buttons use the browser default.

## Motion
| Name | Value |
| --- | --- |
| rise | .6s cubic-bezier(.2,.7,.2,1), from 14px below and transparent (`.r`) |
| draw | 1.6s ease stroke reveal, dash 400 (`.draw`) |
| spin | .8s linear infinite |
| hover | buttons -2px, .25s; step cards -4px, .3s; picker -2px; press scale .97 |

## Components
| Class | Component | States |
| --- | --- | --- |
| .b / .b.g / .t | Primary, secondary, text button | hover, active, disabled |
| .c | Card | step cards lift on hover |
| .in | Field, textarea | focus |
| .nav | Sidebar and sheet item | hover, .on, locked (.q) |
| .tabs | Mobile tab bar | .on |
| .pick / .chip | File picker / selected file | hover, focus-within, .over |
| .stage | Output area | empty, busy, result, locked |
| .bar, .spin | Progress, loading | |
| .toast, .sheet, .note, .row, .av, details | Messages and layout pieces | details open |
