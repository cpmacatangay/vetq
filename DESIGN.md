---
name: VetQ
description: Record-card queue management for a neighbourhood veterinary clinic
colors:
  cabinet: "#1b2a3a"
  cabinet-deep: "#12202e"
  cabinet-soft: "#2a3d52"
  cabinet-line: "#516375"
  cabinet-hover: "rgba(244, 237, 219, 0.08)"
  drawer: "#d8ccb3"
  drawer-edge: "#bfb08f"
  card: "#f4eddb"
  card-raised: "#fbf7ec"
  card-muted: "#ebe2cc"
  card-hover: "#fffdf6"
  card-selected: "#fffaf0"
  ink: "#211f1b"
  ink-muted: "#57503f"
  ink-on-dark: "#f4eddb"
  ink-on-dark-muted: "#b9c4ce"
  tab-blue: "#2c5d97"
  tab-ochre: "#e0a12c"
  tab-ochre-ink: "#2a2107"
  tab-red: "#b23a28"
  tab-ink: "#ffffff"
  stamp-red: "#b23a28"
  positive: "#2f6b45"
  warning: "#7a4a00"
  warning-tint: "#f3dfae"
  danger: "#b23a28"
  danger-hover: "#8f2310"
  danger-contrast: "#fbf7ec"
  border: "#cdbf9f"
  rule-soft: "#e0d5bd"
  control: "#8b7d5e"
  active: "#e7dcc5"
  focus-light: "#2c5d97"
  focus-dark: "#f0b84a"
  scrim: "rgba(18, 29, 41, 0.58)"
typography:
  display:
    fontFamily: "Archivo, system-ui, sans-serif"
    fontSize: "2rem"
    fontWeight: 800
    lineHeight: 1.02
    letterSpacing: "-0.035em"
  title:
    fontFamily: "Archivo, system-ui, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: "-0.02em"
  section:
    fontFamily: "Archivo, system-ui, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 700
    lineHeight: 1.25
    letterSpacing: "-0.01em"
  body:
    fontFamily: "Archivo, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: "0em"
  small:
    fontFamily: "Archivo, system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 400
    lineHeight: 1.4
    letterSpacing: "0em"
  mono:
    fontFamily: "Courier Prime, ui-monospace, monospace"
    fontSize: "0.75rem"
    fontWeight: 700
    lineHeight: 1.3
    letterSpacing: "0.06em"
rounded:
  sheet: "0.875rem"
  card: "0.625rem"
  row: "0.5rem"
  control: "0.375rem"
  stamp: "0.25rem"
  tab: "0.1875rem"
  mark: "0.125rem"
  pill: "62.4375rem"
spacing:
  xs: "0.5rem"
  sm: "1rem"
  md: "1.5rem"
  frame: "0.5rem"
components:
  button-primary:
    backgroundColor: "{colors.cabinet}"
    textColor: "{colors.ink-on-dark}"
    rounded: "{rounded.control}"
    padding: "0.75rem 1rem"
    height: "3rem"
  button-secondary:
    backgroundColor: "{colors.card-raised}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: "0.75rem 1rem"
    height: "3rem"
  button-danger:
    backgroundColor: "{colors.danger}"
    textColor: "{colors.danger-contrast}"
    rounded: "{rounded.control}"
    padding: "0.75rem 1rem"
    height: "3rem"
  input:
    backgroundColor: "{colors.card-raised}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: "0.75rem"
    height: "3rem"
  sheet:
    backgroundColor: "{colors.card}"
    textColor: "{colors.ink}"
    rounded: "{rounded.sheet}"
    padding: "1.5rem"
  card:
    backgroundColor: "{colors.card}"
    textColor: "{colors.ink}"
    rounded: "{rounded.card}"
    padding: "1.5rem"
  record-tab:
    backgroundColor: "{colors.tab-red}"
    textColor: "{colors.tab-ink}"
    rounded: "{rounded.tab}"
    padding: "0 0.75rem"
    height: "1rem"
  status-stamp:
    backgroundColor: "{colors.card-raised}"
    textColor: "{colors.stamp-red}"
    rounded: "{rounded.stamp}"
    padding: "0.25rem 0.5rem"
---

# Design System: VetQ

## Overview

**Creative North Star: "The clinic record card."** VetQ is a working queue tool for a busy neighbourhood vet clinic in daylight. The interface is built from the objects a clinic already trusts: a dark steel card cabinet (`#1b2a3a`) holding buff record cards (`#f4eddb`), coloured index tabs that name each record's prefix, ruled fields, and rubber-stamp status marks. Staff open an ordered index; pet owners see the same card language as one large stamped ticket.

The previous framed-sheet / sage-and-teal world and generic white SaaS dashboards are both rejected. The palette owns whole regions — cabinet blue owns chrome, display and kiosk frames; card stock owns every work surface; drawer buff owns the staff and admin ground — rather than scattering a single accent over neutral grey. Colour does real jobs: index tabs separate visit-reason prefixes, stamp red marks called/urgent/destructive states, archive blue marks links, in-service and focus on light surfaces, ochre marks the newest call and wait duration.

**Key Characteristics:**
- Cabinet-blue chrome (`#1b2a3a`) around buff card stock (`#f4eddb`) on a drawer ground (`#d8ccb3`); no white surfaces anywhere.
- One grotesque family, Archivo (400/500/600/700/800), sets display, headings, body and labels; Courier Prime (400/700) is strictly a data voice for tab labels, group labels, room plates, timestamps, keypad display and raw audit JSON.
- Index tabs: small 16px tabs perched on the top-left edge of cards and rows, coloured archive blue (`#2c5d97`), ochre (`#e0a12c`) or stamp red (`#b23a28`) by ticket prefix, never used as a side bar.
- Rubber-stamp status marks: 2px outlined, rotated 2–4°, uppercase labels in ink, stamp red, archive blue, warning brown or positive green.
- Time made visible: waiting rows and the open record carry a ruled proportional duration bar, not only a minute figure.
- Touch first: 3rem (48px) minimum targets (every button, link, input and select, including a 3rem checkbox hit area), 3.25–4rem kiosk keys, 6rem kiosk primary actions, monumental ticket codes on display.
- One action weight: one filled primary per screen; Cancel/Back are ghost or outlined secondary; danger fill only for confirmed destructive forms. Busy buttons swap their label for an in-place spinner and keep their width; disabled buttons state why.
- Grounded chrome: every screen ends in dark cabinet chrome — staff/admin carry a 3.5rem top bar and a 5.5rem (88px) fixed base bar with live status; landing, sign-in and every kiosk screen close in a sticky 4.5rem (72px) `sheet-base` plinth; admin tabs sit inside the drawer so the only dark top band is the 3.5rem top bar. Measured across all 24 screens, the lower half of the fold always carries equal or more dark+accent weight and never more than 50% sits in the top half.
- One spacing scale: every gap, padding and margin uses just three 8px-grid tokens — `--space-1: 0.5rem`, `--space-2: 1rem`, `--space-3: 1.5rem` — so every screen carries exactly three spacing values on the 8px grid (0.5rem tight, 1rem standard, 1.5rem section).
- Two shadows only: cards and lifts are soft and low; the dialog is the single deep overlay.
- Five units only: `rem` for text and every size, spacing and radius; `%` for layout widths, heights and positioning; `vw` for full-screen scaling; `em` only for letter-spacing; `px` only for borders and outlines.

## Colors

A committed two-field palette — deep cabinet blue and warm card stock — with three tab inks and one stamp red doing state work. No surface is pure white; white (`#ffffff`) appears only as text on red or blue tabs.

### Primary
- **Cabinet Blue** (`#1b2a3a`): page frame, staff/admin top bars, display and kiosk frame, primary buttons, room plates; hover/deep `#12202e`.
- **Archive Blue** (`#2c5d97`): links, light-surface focus ring, in-service stamp, the C-prefix tab and the sign-in panel tab.
- **Stamp Red** (`#b23a28`): brand paw on card stock, called stamp, danger buttons, record tab, clinic-context tag, destructive error text.
- **Ochre** (`#e0a12c`): the newest called ticket border on display, G-prefix tab, waiting duration fill, dark-surface focus ring (`#f0b84a` is the focus variant on the cabinet).

### Secondary
- **Card Stock** (`#f4eddb`): sheets, cards, kiosk screens, display cards and called-ticket newest state.
- **Raised Card** (`#fbf7ec`): queue rows, inputs, inset panels, hovered/selected rows, secondary buttons.
- **Card Muted** (`#ebe2cc`): inset panels (report tiles, older display rows, empty tracks).
- **Drawer Buff** (`#d8ccb3`): the staff/admin ground behind cards; **Drawer Edge** (`#bfb08f`) outlines sheets and inactive room boundaries.

### Neutral
- **Carbon Ink** (`#211f1b`): primary text on card stock and drawer.
- **Muted Ink** (`#57503f`): labels, metadata, timestamps (≥4.5:1 on card stock and drawer).
- **Dark Ink** (`#f4eddb`) and **Dark Muted Ink** (`#b9c4ce`): text and metadata on the cabinet.
- **Border** (`#cdbf9f`) and **Rule Soft** (`#e0d5bd`): full card edges and ruled separators.
- **Control** (`#8b7d5e`): input, select and secondary-button outlines on card stock (≥3:1).
- **Tab Ink** (`#ffffff`): text on archive-blue and stamp-red tabs/stamps.
- **Positive** (`#2f6b45`), **Warning** (`#7a4a00` on **Warning Tint** `#f3dfae`): completed state and reconnect notices.

### Named Rules
**The Card Stock Rule.** Every work surface is card stock or raised card; true white never fills a surface, only text on coloured tabs.

**The One Data Colour Rule.** Archive blue, ochre and stamp red are reserved for identity (prefixes), state (called, in service, waiting, completed), focus and the primary dark fill; they are never decorative accents.

## Typography

**Display / Body Font:** Archivo (400/500/600/700/800), self-hosted latin subsets for offline use. A sturdy grotesque with a wide weight range; 800 for display, 700 for titles and group headings, 600/500 for controls and labels, 400 for body copy.

**Label-Mono Font:** Courier Prime (400/700), self-hosted latin subsets, used only for tab labels, uppercase group headings, room plates, timestamps, the keypad display and raw audit JSON. Ticket codes are Archivo 800 at display scale, not mono.

### Hierarchy
- **Display** (Archivo 800, 2rem base token; real-world clamps in rem: landing 3–4.5rem, sign-in 2.25–3.25rem, kiosk home 3–5.5rem, issued ticket clamp(3rem, 7vw, 5.5rem), open record 2.75rem, queue code 1.875rem, display ticket number clamp 2.75–4.25rem landscape and clamp 4–7rem portrait, never below 2.5rem): screen titles, ticket codes, pet names.
- **Title** (Archivo 700, 1.5rem, line-height 1.2, tracking -0.02em): screen headings such as Staff console / Admin (1.75rem in the top bar), card headings, kiosk flow headings (clamp 2.25–3.25rem).
- **Section** (Archivo 700, 1.125rem): card outline headings, sign-in copy (1.125rem, line-height 1.5).
- **Body** (Archivo 400, 1rem, line-height 1.5; 0.875rem dense lists and 0.75–0.8125rem labels): interface copy; metadata and field labels in muted ink at 0.75–0.8125rem weight 600.
- **Mono / Label** (Courier Prime 700, 0.6875–0.75rem, tracking 0.06–0.09em, uppercase for tabs and group headings): tab labels, called/in-service group labels, room plates, timestamps, keypad display (clamp 2.5–4.5rem).

### Named Rules
**The Two-Voice Rule.** Archivo carries every word a person reads; Courier Prime carries only the typewritten furniture — labels, plates, times, keypad and JSON. Never set headings or ticket codes in mono.

**The Monumental Code Rule.** Ticket codes are the largest element in their context (queue row 30px, open record 44px, kiosk issued 56–128px, public display 44–68px), set 800 weight with tight tracking (-0.03em to -0.045em).

## Layout

- **Frame:** 0.5rem cabinet-blue frame (`--frame-gap`); display sits fixed inside it; kiosk screens are full-bleed card-stock sheets inset 0.5rem with 0.875rem radius, stacked above a cabinet `sheet-base` plinth; staff and admin use a 3.5rem cabinet top bar over a drawer sheet (`margin: 1rem`, 0.875rem radius, 1.5rem padding) and end in a fixed 5.5rem cabinet base bar (`--app-base-height`).
- **Staff:** two-column grid inside the drawer — a slim card-stock "Appointments today" strip, the queue index and reports on the left (`minmax(0, 66%)`), the add walk-in form, open record, appointments and today's tickets on the right (`minmax(0, 1fr)`, ~32%) — 1.5rem gap and column rhythm. The queue card opens with the action toolbar (Room, Call next, Add walk-in) under the Appointments today strip, closed by a 2px rule, so controls are always in the first viewport; rows stack with 0.5rem gaps and 1rem room for each protruding tab in normal page flow, followed by the Rooms strip. A hint line under the toolbar states why Call next is unavailable when the queue is empty or no room is active. At ≤560px the top bar collapses to one row (the signed-in user line is hidden) and the base bar keeps the footer grounded. 
- **Admin:** a drawer header band carries the index tabs on drawer buff (the active tab is a raised card-stock tab, inactive tabs muted ink); the fieldset joins it below with a 0 border seam. Because the tabs sit in the drawer, the only dark top band is the 3.5rem top bar. Admin pages are card-stock cards inside the drawer with 1.5rem padding, 3rem list rows and 1px rule separators, forms capped at 45% width; the 5.5rem base bar closes the screen.
- **Kiosk:** `.kiosk-root` is a flex column on the cabinet: the card-stock screen flexes above a 4.5rem cabinet `sheet-base` plinth (context label + "Ask staff if you need help"). Home is a two-column grid (`58%` lead + remaining actions column; a cabinet-blue "How the queue works" panel with card-stock step cards right) that stacks in portrait; the dark panel and base plinth ground the lower half. Flow screens centre a content column at 58% width in landscape and 94% in portrait; reasons, keypad and forms are full width of that column; the issued record card is 46% landscape / 92% portrait; OSK keys are 3.25rem (4rem in portrait).
- **Display:** fixed card inset 0.5rem on the cabinet. Landscape grid `62% + remaining` with called tickets left and a cabinet-outlined "Next up" panel right (card-stock heading, rows and ruled lines on the cabinet ground); portrait stacks with the called band centred in the upper 1.5fr field and next-up rows distributed across the remaining dark panel, keeping the lower half heavy. Called rows are card-stock cards with a 2px ochre ring (box-shadow) on the newest; room plates are solid stamp red (newest) or archive blue. In portrait the called row reflows to number + room over pet and the ticket number scales to `clamp(4rem, 9.5vw, 7rem)` so the newest call reads from across a 1080×1920 wall.
- **Landing / sign-in:** a card-stock sheet centred on the cabinet (landing 82% wide, 100% under 51.25rem; sign-in full-height within the 0.5rem frame) with brand header, intro column (`32%` landing, `64%` sign-in), raised form panel with a protruding tab, and a sticky `sheet-base` plinth inside the sheet so the dark grounding bar stays at the bottom of the viewport on mobile too.
- **Spacing:** exactly three tokens — `--space-1: 0.5rem` (8px), `--space-2: 1rem` (16px), `--space-3: 1.5rem` (24px) — plus `--tab-height: 1rem`, `--frame-gap: 0.5rem`, `--gap: 1.5rem`, `--app-base-height: 5.5rem` (88px) and `--touch-min: 3rem`. Every padding, margin, gap and inset is one of those three tokens, 0, auto or a clamp between them (e.g. `clamp(var(--space-2), 4vw, var(--space-3))`); the 8px grid is enforced by `client/tests/units.test.tsx` (no literal spacing values, no removed tokens, no 4px/12px gaps). `--tab-height` (1rem) is a component height, not a gap. Padding follows type: 0.5rem 1rem controls for 1rem text, 1rem 1.5rem kiosk actions for 1.375rem text, 1.5rem cards and sheets.
- **Type scale tokens:** `sm` 12, `label` 13, `dense` 14, `base` 16, `section` 18, `lg` 20, `title` 24, `display` 32, kiosk `md` 18 / `lg` 22.
- **Breakpoints:** 900px staff/admin fold and topbar wrap, 820/760/600px landing and sign-in, 700px display reflow, 640px base-bar padding, 560px single-row mobile topbar and record fields stack, plus orientation media queries for kiosk and display.

**The One Scale Rule.** Every screen uses the same three 8px-grid spacing values — 0.5rem tight (8px), 1rem standard (16px), 1.5rem section (24px) — for every padding, margin and gap; there are no other spacing values, no 4px/10px/12px/20px steps, and padding scales with type (0.5×1rem controls for 1rem, 1×1.5rem kiosk actions for 1.375rem, 1.5rem cards and sheets).

**The Five Units Rule.** Lengths use five units only: `rem` for text and every component size, spacing, radius and shadow (`--space-1..3`, `--touch-min: 3rem`, `--tab-height: 1rem`, `--app-base-height: 5.5rem`, type scale and radii); `%` for layout — landing sheet 82%, staff grid 66% / remaining, sign-in 64% / remaining, landing body 32% / remaining, kiosk home 58% / remaining, kiosk flow column 58% landscape / 94% portrait, issued card 46% / 92%, display grid 62% / remaining, admin/delete/denied container widths, form caps and readability measures; `vw` only for full-screen section clamps (kiosk, display, landing, sign-in); `em` only for letter-spacing; `px` only for border and outline widths (1px, 2px, 2.5px, 3px). Breakpoints are rem media queries; `vh`, `ch`, `vmin` and `vmax` are not used. Enforced by `client/tests/units.test.tsx`.

## Elevation & Depth

Tonal layering does the structural work: cabinet → drawer → card → raised card. Shadows are soft and low, carried by cards and lifted rows; there are no hard offset shadows.

**Shadow Vocabulary**
- `--shadow-card`: `0 1px 2px rgba(33, 31, 27, 0.14), 0 6px 14px rgba(33, 31, 27, 0.1)` — cards, sheets, display rows, dialogs' resting layers.
- `--shadow-lift`: `0 10px 22px rgba(27, 42, 58, 0.22)` — selected queue rows, landing/sign-in sheets, denied sheet.
- `--shadow-dialog`: `0 20px 52px rgba(18, 29, 41, 0.42)` — the transfer / occupied-room dialog over the `--color-scrim` backdrop only.
- `--shadow-row`: `0 1px 0 rgba(33, 31, 27, 0.08)` — card-row resting edge.

**The Quiet Index Rule.** A selected row lifts and brightens its card (`#fffaf0`, 2px cabinet ring via box-shadow so padding never shifts); unselected rows never dim, blur or lose contrast.

**The Grounded Base Rule.** Every screen puts a dark cabinet plinth under its content — the 5.5rem `app-base` (staff/admin), the sticky 4.5rem `sheet-base` inside landing/sign-in sheets, or the 4.5rem kiosk `sheet-base` under the screen sheet — and the admin tabs sit in the drawer so the top dark band is only the 3.5rem top bar. Measured dark+accent weight across the fold on all 24 captured screens: the lower half is heavier on every screen and the top half share stays between 16% and 50% (well under the 60% ceiling).

## Shapes

Sheets use 0.875rem corners; cards use 0.625rem; rows and admin list tiles use 0.5rem; controls (buttons, inputs, selects) use 0.375rem; status stamps use 0.25rem; index tabs use 0.1875rem on top corners; small markers use 0.125rem; the reconnect pill uses 62.4375rem. Border widths stay in px (1px edges, 2px rules and stamps, 2.5px heavy stamps, 3px focus outlines). Borders are 1px `#cdbf9f` for card edges and 2px `#cdbf9f` for section rules; controls use 1px `#8b7d5e`; selected rows and the newest called card use full rings (`box-shadow: 0 0 0 2px` in cabinet blue or ochre) so layout never shifts. Index tabs are physical tabs on the top edge — the system never uses a coloured bar down one side of a rounded box. No gradients, no glass, no pill navigation.

## Components

- **Appointments today strip:** a slim card-stock band above the queue card with a mono uppercase "Appointments today" label, up to three today's bookings (`HH:MM Pet · Reason` with mono times), a "+N more" overflow, and a right-aligned "N booked" count; when empty it says "No appointments today." The full booking form stays in the Appointments card below.
- **Buttons:** 3rem minimum height and width (never below 2.75rem), 0.375rem radius, Archivo 600 1rem, padding 0.5rem 1rem. **One primary per screen:** staff = Call next; audit = Apply filters; each admin tab = its Add/Save action; kiosk = Take a ticket / Get my ticket / Check in / Check / Done; sign-in = Sign in. Every Cancel is ghost (transparent, muted ink) and Back is secondary; every other action is secondary; destructive forms (Delete ticket, Purge history) use a danger-outline (transparent, red text/border, fills red on hover) so no second filled primary competes. Primary is cabinet blue (`#1b2a3a`) with card-stock text (`#f4eddb`), hover `#12202e`; secondary is raised card (`#fbf7ec`) with ink text and 1px `#8b7d5e` border, hover card-muted and muted-ink border, active `#e7dcc5`; danger is `#b23a28` with `#fbf7ec` text, hover `#8f2310`. Disabled reasons are visible: an adjacent `.form-hint` line explains every form/toolbar/pagination/destructive disable (plus `title` + `aria-description` on the button). Focus is a 3px outline offset 2px — archive blue on light surfaces, ochre (`#f0b84a`) on the cabinet; `outline: none` is never shipped. Pressed buttons shift 1px; disabled controls use 0.55 opacity and never show hover; all transitions collapse to 0.01ms under reduced motion. `TouchButton` adds `loading` (keeps the label in layout so width and accessible name hold, hides it with opacity 0, overlays a 20px spinning ring, sets `aria-busy`, disables the button so a second click is ignored, and stops the spinner under reduced motion) and `disabledReason` (title + `aria-description` explaining the prerequisite, with a visible `.form-hint` beside form controls where the reason is a missing value).
- **Inputs & selects:** raised card fill, 1px `#8b7d5e` border, 0.375rem radius, 3rem minimum height (kiosk flow 3.5rem), padding 0.5rem 1rem, 1rem text (kiosk flow 1.125rem); label 13px weight 600 in muted ink above; hover border muted ink, focus border archive blue. Admin checkboxes use a 48px hit area (`appearance: none`) with a 24px SVG-drawn box (raised card / control border unchecked, archive blue with a white tick checked) inside `.admin-check` rows. Required fields keep native `required`; hints use 12px muted text.
- **Sheets & cards:** card-stock sheets with 0.875rem radius; cards use 0.625rem radius, 1px `#cdbf9f` border, 1.5rem padding and `--shadow-card`. Cards are separated by 1.5rem in staff and admin; landing/sign-in/kiosk sheets close with a `sheet-base` plinth. Nested cards are not used; lists inside cards use ruled rows.
- **Queue rows & index tabs:** `.queue-ticket` is a 68px-min raised-card button with a protruding 16px top-left tab showing the prefix letter (`blue` for C/D, `ochre` for G/A, `red` for V/E, fallback cycle), a 30px Archivo 800 code beside the pet name, the plain-text meta line in muted ink, an 8px ochre proportional wait bar with a mono minute label (aria-hidden; the meta line carries the same data), a cabinet room plate when a room is assigned, and a rotated stamp on the right; selection uses a 2px cabinet ring (`box-shadow`) and a lifted card without changing padding. `aria-label` stays `Ticket <number> <pet>` with `aria-describedby` carrying owner/reason/flag/wait/status. Called rows carry the same anatomy: the queue snapshot's `rooms[].activeTickets` includes owner, visit reason, type, priority and waited minutes alongside the original keys, so called rows show the full meta line, wait bar, room plate and called stamp.
- **Status stamps:** 2px current-colour outline, 4px radius, 11–14px Archivo 800 uppercase, tracking 0.08em, rotated -4° to +1.5°; ink for waiting, stamp red for called, archive blue for in service, warning brown for on hold, positive green for completed, muted ink for skipped/no-show/cancelled.
- **Open record (ticket detail):** card-stock card with a protruding record tab, 44px Archivo 800 "Ticket C01", owner line 20px, a status stamp top-right, the visit reason, a two-column ruled field grid (Appointment, Status, Wait with a proportional bar, Room, Urgent, Recalls), a full-width primary action (Visitor arrived: start service / Complete) over a two-column secondary action grid, the priority form, and a stamped mono-time history.
- **Admin tabs:** index tabs sit in a drawer-buff header band above the fieldset (same margin and radius family, no dark top band); the active tab is a card-stock raised tab with ink text, inactive tabs are muted ink that darken on a card-muted hover, all 3rem tall; the fieldset joins beneath with its top border removed.
- **Dialogs:** `role="dialog"` over the scrim backdrop, card-stock panel, 14px radius, 24px padding, title 24px, `--shadow-dialog`, 48px primary confirm and secondary cancel; focus moves to the first control, Tab is trapped, Escape and backdrop close, and focus returns to the trigger.
- **Sign-in screens:** Staff and Admin share one full-height card-stock sheet on the cabinet: brand + red context tag header, intro (36–52px heading, 18px copy, ruled scope list with coloured square markers) and a raised form panel with a protruding "Sign in" tab, Username/Password, full-width Sign in button and a 48px reciprocal link. Staff ids are `login-*`, admin ids `admin-*`.
- **Landing directory:** card-stock sheet with brand header and "Clinic queue" mono label, large "VetQ" display, and a 2×2 grid of route cards, each with a protruding letter tab (K blue, D ochre, S red, A cabinet), title, description and underlined action line; cards lift 2px on hover.
- **Kiosk icons & home:** 1.5–1.75rem inline SVG stubs (2px stroke, round joins) paired with visible labels; paw mark 1.5–1.75rem. Home actions are full-width within the lead column: cabinet-blue primary (6rem) and raised-card secondaries (4.5rem); the steps panel is a cabinet-blue block containing three card-stock mini cards with numbered tabs (1 blue, 2 ochre, 3 red), grounding the lower/right side of the home screen.
- **Kiosk issued ticket & check result:** the issued ticket is a raised card-stock record card (max 860px) with a protruding prefix tab, a rotated "Status: …" stamp, a 48–88px Archivo 800 "Ticket C01" code, the pet name, a ruled status block (position and estimated wait / room message), and an 88px primary Done button. The check result is the same record card in small: prefix tab, status stamp, ticket code and status lines.
- **Public display rows:** card-stock called rows with prefix tab, 2.75–4.25rem Archivo 800 "Ticket K01", pet name, and a solid room plate (stamp red on the newest, archive blue otherwise); the newest row carries a 2px ochre ring and raised-card fill. Next-up panel is transparent on the cabinet with a cabinet-soft outline, card-stock "Next up" heading and 1.25–2rem rows on cabinet-soft rules; reconnect and audio badges are warning-tinted pills.
- **Cabinet base bar:** a fixed 5.5rem cabinet-blue footer on signed-in staff/admin screens (`AppBase`) with the ochre paw + VetQ lockup, a live status ("Queue synced" / "Offline" on staff, "Clinic administration" on admin; never a second "Reconnecting…" string), and right-aligned Courier status ("4 waiting", "1 called", "1 in service" on staff; "Local clinic network" on admin). Signed-in screens reserve `calc(var(--app-base-height) + 1rem)` bottom padding; stats hide below 40rem.
- **Sheet base plinth:** `SheetBase` closes landing, staff/admin sign-in and every kiosk screen: a 4.5rem cabinet-blue bar (rounded 0.375rem inside sheets; full width under kiosk screens) with ochre paw + VetQ lockup, the context label ("Clinic queue", "Staff console", "Clinic administration", "Kiosk", "Take a ticket", "Your ticket", "Check my ticket", "Appointment check-in") and a right-aligned Courier note ("Local clinic network" or "Ask staff if you need help"). Inside sheets it is `position: sticky; bottom: 0` so the plinth stays visible at the bottom of mobile viewports while content scrolls.
- **Reconnect / status notices:** warning-tinted pill (`#f3dfae` fill, `#7a4a00` text) — centered above staff/admin, fixed top-center on kiosk, absolute top-center on display, bottom-right audio badge on display.

## Do's and Don'ts

### Do:
- **Do** keep all colours, radii, spacing, shadows and type on the tokens in `client/src/theme.css`; every spacing value is a `--space-*` token (4/8/12/16/24/32/48/64) or 0/auto.
- **Do** keep exactly one filled primary button per screen; every Cancel is ghost, Back and other actions are secondary, destructive forms are outlined danger; no dark top band beyond the 3.5rem top bar, and every screen ends in its dark base plinth.
- **Do** show loading as a spinner in place of the label while preserving button width and action name, set `aria-busy`, and ignore repeat clicks until the action resolves.
- **Do** give every disabled button a `disabledReason` (title + `aria-description`) and a visible `.form-hint` when the reason is a missing field value.
- **Do** keep every button, link, input and select at least 44px tall (3rem is the token minimum), keep every spacing value to 0.5rem / 1rem / 1.5rem, and never ship `outline: none`.
- **Do** keep the cabinet (`#1b2a3a`) as chrome and frame, card stock (`#f4eddb`) as every work surface, and drawer buff (`#d8ccb3`) as the staff/admin ground.
- **Do** use Archivo for everything a person reads and reserve Courier Prime for tab labels, group headings, room plates, timestamps, keypad display and raw JSON.
- **Do** mark record identity with protruding top-edge index tabs (blue/ochre/red) and state with rotated 2px-outline status stamps; express wait time as a proportional ruled bar as well as minutes.
- **Do** keep ticket codes monumental (30px queue, 44px record, 56–128px issued, ≥40px display) and set them in Archivo 800.
- **Do** keep every control at least 48px tall and preserve the 3px focus ring (archive blue on light, ochre on the cabinet).
- **Do** pair every kiosk icon with a visible plain-language label; icons are `aria-hidden`.
- **Do** describe dynamic kiosk status with `role="status"` / polite live regions and keep audio announcements paired with the visual board.
- **Do** keep the shared patterns: `SignInScreen`, `Modal`, `RetryNotice`, `labels.ts`, `TouchButton` variants, `.card`, `.admin-list`, `.signin-*`, `.record-tab` / `.queue-ticket__tab`.

### Don't:
- **Don't** use true white surfaces, grey SaaS cards, gradients, glass/blur chrome, pill navigation, sparklines or KPI icon tiles.
- **Don't** add a coloured bar down the side of a rounded box; index tabs live on the top edge and selection uses a full 2px cabinet ring (box-shadow).
- **Don't** ship a screen without its dark bottom plinth or let the top half carry the dark mass alone; layout widths use %, not fixed rem columns.
- **Don't** add any fourth spacing value, off-grid 4px/12px gap, or literal rem spacing outside the three `--space-*` tokens.
- **Don't** let a sticky footer overlay row text; the plinth sits at the edge of the sheet (or as a fixed base below the scrollable content).
- **Don't** use hard offset shadows, resting shadows on controls or more than the documented radius tiers.
- **Don't** set headings, ticket codes or button labels in Courier Prime, and don't use tracked uppercase as decorative eyebrow text outside tabs, group labels and stamps.
- **Don't** use owner names, visit reasons or pet names in public display or spoken announcements.
- **Don't** rename actions or form labels in copy changes: keep "Take a ticket", "Sign in", "Call next", "Visitor arrived: start service" and existing field labels stable.
- **Don't** dim or lower contrast on unselected rows when a ticket is selected; the selected row lifts instead.
