# Operate — Design System (`DESIGN.md`)

The single source of truth for how Operate looks and moves. Humans and AI assistants follow this file before writing UI.

- **Product:** Operate is a touring-operations app for artists, tour managers and crew. It covers shows, travel, stays, contacts, notes, ideas and invoices.
- **Audience:** people on the road. They check the day's plan on a phone between a flight and soundcheck, and they plan the tour on a laptop.
  - Phone screens must be glanceable one-handed.
  - Desktop must use the extra width properly.
- **Aesthetic:** dark-mode-first, premium and calm. Near-black surfaces, hairline borders, one violet accent and Apple-style status colours. A light theme exists and must always work.
- **Stack:**
  - React 19 with React Router 7 (HashRouter), bundled by Vite.
  - A TypeScript engine in `src/engine`, compiled to `js/`.
  - One global stylesheet, `styles.css`, built on CSS custom properties. There is no Tailwind.
  - Inter (variable weight 400–700, self-hosted at `fonts/inter-latin.woff2`).
  - Icons are an in-house SVG set: `ICON` in `src/engine/state.ts`, rendered in React with `<Icon name>` from `src/show/ui.tsx`.

**Source of truth for values:** the `:root` and `[data-theme="light"]` blocks at the top of `styles.css`. If this file and those blocks ever disagree, the CSS wins: fix this file in the same change.

---

## 1. Design philosophy & core principles

1. **Today first, one glance.** Every screen answers "what do I need right now?" before anything else. The most time-critical fact goes at the top-left of its card, in `--text` at weight 600–700. Supporting facts follow in `--text-2` and metadata in `--text-3`. Never more than three text tones in one card.
2. **Flat surfaces, hairline structure.** Hierarchy comes from surface steps (`--bg` → `--card` → `--card-2` → `--card-press`) and 1px `--stroke` borders, not from shadows. In dark mode, cards carry no drop shadow. Elevation shadows belong only to things that float: sheets, dialogs, toasts, menus and the CTA glow.
3. **One accent, used on purpose.** Violet (`--accent`) marks what is actionable or selected: the primary action, the active tab, the selected chip, the focus ring. Never use it for decoration or body text. Status colours (green, orange, red, blue) only ever mean status.
4. **Phone-native, desktop-proper.** Design at 390px first, then make sure ≥900px is laid out well rather than just stretched:
   - Bottom sheets become centred dialogs or side panels.
   - The tab bar becomes a sidebar rail.
   - Single-column stacks become grids.
   - Hover states exist only on devices that can hover.

---

## 2. Color system (design tokens)

Always use the token, never the hex. Dark is the `:root` default; light is applied with `[data-theme="light"]` on `<html>`.

### 2.1 Backgrounds & surfaces

| Token | Dark | Light | Use |
| --- | --- | --- | --- |
| `--bg` | `#0a0a0c` | `#F7F7FA` | App background behind everything |
| `--bg-elev` | `#0a0a0c` | `#FFFFFF` | Sheets and dialogs |
| `--card` | `#0b0b0d` | `#FFFFFF` | Cards, inputs, list groups, chips |
| `--card-2` | `#0d0d0f` | `#F7F7FA` | Nested or secondary surfaces, focused input, `btn secondary` |
| `--card-press` | `#101012` | `#EFEFF4` | Pressed and hovered rows and cards |
| `--app-shell-bg` | radial violet/scarlet ambience over `--bg` | lighter variant | `body` only. Never re-apply on inner elements |

### 2.2 Text

| Token | Dark | Light | Contrast on `--card` (dark / light) | Use |
| --- | --- | --- | --- | --- |
| `--text` | `#f5f5f7` | `#18181B` | 18.1 : 1 / 17.7 : 1 | Primary text, row titles, values |
| `--text-title` | `rgba(245,245,247,.84)` | `#18181B` | — | Page, section and hero titles |
| `--text-2` | `#a1a1aa` | `#666674` | 7.7 : 1 / 5.7 : 1 | Supporting text, ledes, idle chip labels |
| `--text-3` | `#83838f` | `#71717A` | 5.3 : 1 / 4.8 : 1 | Metadata, timestamps, placeholders, trailing values |

All three text tones pass WCAG AA (4.5 : 1) on every surface in both themes. Do not introduce a fourth, fainter tone.

### 2.3 Borders

| Token | Dark | Light | Use |
| --- | --- | --- | --- |
| `--stroke` | `rgba(255,255,255,.08)` | `#E5E5EB` | Default 1px border for cards, inputs, rows and dividers |
| `--stroke-strong` | `rgba(255,255,255,.14)` | `#D4D4DE` | Sheet and dialog edges, grabber, toast, emphasised containers |
| `--hairline` | `inset 0 1px 0 rgba(255,255,255,.045)` | `inset 0 1px 0 rgba(24,24,27,.05)` | Top-edge highlight on raised controls (chips, CTA, header buttons) |

### 2.4 Accent

| Token | Dark | Light | Use |
| --- | --- | --- | --- |
| `--accent` | `#6E35F7` | `#6D28D9` | Fills: primary buttons, active segment, outline rings, focused-input border |
| `--accent-2` | `#9168F9` | `#5B21B6` | Accent **text and icons** in dark mode, focus ring, input caret |
| `--accent-soft` | accent at 16% | accent at 30% | Tinted icon tiles, selected backgrounds, intro cards |
| `--cta-gradient-bg` / `-hover` | accent 38%→14%→`--card` at 155° | accent 40%→15%→`--card` | `btn cta`, show CTA header bars (`.show-cta-head`) |
| `--cta-secondary-bg` / `-hover` | accent 11%→3%→`--card` | accent 12%→4%→`--card` | `btn cta-secondary` |

Contrast rules:

- **Dark mode:** `--accent` on `--bg` is only 3.3 : 1. Use it for fills, rings and large glyphs (24px or more) only. Any accent-coloured text or small icon uses `--accent-2` (5.2 : 1).
- **White on `--accent`:** 6.0 : 1 in dark and 7.1 : 1 in light. Labels on accent fills are always `#fff`.
- **Light mode:** `--accent` on white is 7.1 : 1 and is fine for text.

### 2.5 Status

| Token | Dark | Light | Soft fill (dark / light) | Meaning |
| --- | --- | --- | --- | --- |
| `--green` | `#32d74b` | `#15803D` | `--green-soft` 16% / 20% | Confirmed, paid, on time, done |
| `--orange` | `#ff9f0a` | `#A16207` | `--orange-soft` 16% / 18% | Pending, needs attention, holds, warnings |
| `--red` | `#ff453a` | `#B91C1C` | `--red-soft` 16% / 16% | Cancelled, overdue, destructive, errors |
| `--blue` | `#0a84ff` | `#1D4ED8` | `--blue-soft` 16% / 16% | Informational, travel, links to external info |
| `--pink` `--teal` `--yellow` | `#ff375f` `#40cbe0` `#ffd60a` | *(not overridden)* | — | Category dots and tags only |

Rules:

- **Badge pattern:** status text sits on its own `-soft` fill, e.g. `color:var(--red); background:var(--red-soft)`. Every status token passes AA as text on `--card` in both themes (lowest: light orange, 4.9 : 1).
- **`--pink`, `--teal`, `--yellow`:** these have no light-theme values and fail contrast as text on white. Use them only as fills, dots or icon tiles, never as text.
- **Never carry meaning by colour alone.** Pair status colour with a word or icon ("Cancelled", a check).

---

## 3. Typography

**Family:** `var(--font)`, which is Inter with system-ui fallbacks.

- Inter is self-hosted in a `@font-face` at the top of `styles.css`, weight range 400–700, `font-display: swap`.
- There is no monospace font. Times, dates, money, flight numbers and counts use Inter with `font-variant-numeric: tabular-nums`.

**Body defaults:** 16px root, `letter-spacing:-0.01em`, `-webkit-font-smoothing:antialiased`. In dark mode only, `text-shadow:var(--text-shadow)`; light mode sets it to `none`.

**Weights in use:** 400 regular, 500 medium (controls), 600 semibold (emphasis), 680 (large titles only) and 700 bold (headings, row titles). Do not add 300, 800 or 900. The font file does not contain them.

| Role | Class (reference) | Size | Line-height | Weight | Letter-spacing | Colour |
| --- | --- | --- | --- | --- | --- | --- |
| **H1 / page title** | `.lg-title` | 33px (2.0625rem); 30px at ≤380px | 1.06 | 680 | -0.035em | `--text-title` |
| **H2 / hero title** | `.show-hero-title` | 26px (1.625rem); 24px at ≤380px | 1.08 | 700 | -0.03em | `--text-title` |
| **H3 / section title** | `.section-title` | 19px (1.1875rem) | 1.2 | 700 | -0.022em | `--text-title` |
| **H4 / row & card title** | `.row .body b` | 16px (1rem) | 1.25 | 700 | -0.01em | `--text` |
| **Lede** | `.lg-sub`, `.sheet-lede` | 14px (0.875rem) | 1.3 (single line) / 1.45 (paragraph) | 400 | -0.01em | `--text-2` |
| **Body** | default | 15px (0.9375rem) | 1.45 | 400 | -0.01em | `--text` |
| **Input text** | `.input` | 16px (1rem), **never smaller** | 1.45 | 400 | -0.01em | `--text` |
| **Control label** | `.seg button`, `.chip`, `.cta-outline` | 13.5px | 1.2 | 500 | -0.01em | context |
| **Field label** | `.field label` | 13px (0.8125rem) | 1.3 | 700 | -0.01em | `--text` |
| **Secondary / meta** | `.row .body span`, `.row .trail` | 13px (0.8125rem) | 1.35 | 400 | -0.01em | `--text-3` |
| **Caption / eyebrow** | `.shows-month` | 12px (0.75rem) | 1.3 | 500 | +0.05em, UPPERCASE | `--text-3` |
| **Micro** | badges, counters, tiny tags | 11px (0.6875rem) | 1.2 | 600 | +0.02em | context |
| **Numeric / "code"** | any time, date, amount or code | inherits | inherits | inherits | +0.02em for large standalone numbers | add `tabular-nums` |

Rules:

- **Text uses only the sizes in this table**, plus a few one-off display sizes for special cards (17–28px, e.g. empty-state titles, picker hero values). The only half-pixel size is the 13.5px control label; nothing under 11px.
- **Fluid `clamp()` sizes** are only for hero titles that must scale between phone and desktop (e.g. `clamp(28px,5vw,34px)`), with a minimum of 22px.
- **Headings tighten, captions loosen.** Negative tracking at 16px and above, positive tracking only on uppercase captions.
- **Long names truncate on one line** with `white-space:nowrap; overflow:hidden; text-overflow:ellipsis` inside a `min-width:0` flex child. Never let a title push a trailing value off-screen.

---

## 4. Spacing, grid & layout

**Base unit: 4px.** Use the scale tokens:

| Token | `--s-1` | `--s-2` | `--s-3` | `--s-4` | `--s-5` | `--s-6` | `--s-7` |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Value | 4px | 8px | 12px | 16px | 24px | 32px | 44px |

Standard measurements:

- **Page side padding** (`--pad-x`): 20px on phones, 16px at ≤380px, 24px at ≥900px. Always combine it with the safe-area insets: `max(var(--pad-x), env(safe-area-inset-left))`.
- **Card padding:** 18px. List rows: 14px vertical, 16px horizontal, with a 13px gap between icon and text.
- **Gaps:**
  - 8px between sibling chips and buttons in a row (`.home-actions`)
  - 11px in `.btn-row`
  - 12px between paired fields (`.row-2`)
  - 14px below each `.field`
- **Minimum tap target:** `--tap` = 44 × 44px. Touch-only controls grow at ≤899px (chips 36px tall, segments 42px tall).
- **Phone chrome:** the bottom tab bar is `--nav-h` = 86px + safe-area. Scroll containers pad their bottom by `--nav-h + 16px`.

**Breakpoints** (mobile-first; `max-width` only to fix phone-specific issues):

| Width | Behaviour |
| --- | --- |
| ≤380px | Compact phone: smaller titles, 16px page padding |
| ≤899px | Phone and tablet: bottom tab bar, bottom sheets, show page as an accordion |
| **≥900px** | **Desktop**: sidebar rail (open width 144px), centred dialogs, full sheets as a right-side panel, show page section tabs, `--nav-h:0` |
| ≥1024px | Wide desktop: extra columns where a screen defines them |

Prefer **container queries** for components that live at many widths, such as the flight card (`@container flight-card`, steps at 400px and 900px).

**Max widths:**

- Content area: full width on desktop (`--content-max:none`). Grids decide the column count.
- Centred dialog: `min(520px, 90vw)` × max 85vh.
- Full side panel: `min(560px, 42vw)`.
- Date/time picker: `min(420px, 92vw)`.
- Auth card: 400px.
- Toast: 400px on desktop, 88% on phones.

**Border radius ladder** (pick from this list, nothing else):

| Radius | Use |
| --- | --- |
| `999px` | Pill buttons (`cta-outline`, `cta-solid`, `home-action`), counters, grabbers, progress bars |
| `50%` | Circular icon buttons (`.header-btn`), avatars, spinners |
| `28px` `--radius-lg` | Desktop dialogs and pickers |
| `26px` | Phone bottom-sheet top corners |
| `22px` `--radius` | Large feature panels (`.page-intro`) |
| `20px` | Filter chips (`.chip`) |
| `16px` | **Cards**, primary buttons (`.btn`), home widgets |
| `14px` | Inputs, pills, toasts, nav icon tiles |
| `13px` | Segmented control track |
| `11px` | 38px icon tiles inside rows |
| `10px` | Segmented control buttons |
| `8px` | Focus-ring rounding, small tags, menu items |
| `4px` | Inline search highlights, scrollbar thumbs |
| `0` | Full-bleed edges (full-screen sheets, flush rows) |

Nested radii: an inner element's radius = outer radius − padding between them (e.g. a 13px segment track with 3px padding holds 10px buttons).

---

## 5. Component guidelines

Every component below already exists in `styles.css`. **Reuse the class; do not restyle it locally.** If you need a new primitive, add it to this file first.

### 5.1 Buttons

**Short names (use these in chat and reviews):** **Button 1** = solid accent chip · **Button 2** = chip outline · **Button 3** = filter chip · **Button 4** = sheet secondary bar.

| Name | Classes | Default | Hover (`@media (hover:hover)` only) | Pressed (`:active`) | Use |
| --- | --- | --- | --- | --- | --- |
| **Button 1** — solid accent chip | `cta-solid` (+ `home-action` for Home sizing) | `--accent` fill, white label, 999px radius, 42px min-height, 13.5px/500 | Lighter: `color-mix(in srgb, var(--accent) 78%, #fff)`, label stays white | `scale(0.98)` | Home **Create** |
| **Button 2** — chip outline | `cta-outline` or `home-action` | Transparent, 1px `--accent` ring, `--text` label, `--accent-2` icon | Fills `--accent`, label and icon go white | `scale(0.98)`, accent mixed 86% with black | Home uploads, widget actions |
| **Button 2 muted** | `cta-outline secondary` | As Button 2 | Ring shifts to `--accent-2`; **no fill** | As Button 2 | Lower-priority pill actions |
| **Button 3** — filter chip | `chip cta-filter-chip` | `--card` fill, `--stroke` border, `--text-2` label, 20px radius | Border goes `--accent` | `scale(0.94)` | Filters. `.on` = accent ring, white label (dark) / black label (light) |
| **Button 4** — sheet secondary bar | `btn secondary` | `--card-2` fill, 1px `--stroke`, `--text` label, full width | `brightness(1.08)` | `scale(0.97)` | **+ Add flight**, Add person. Leading `+` icon |
| Sheet primary | `btn` | `--accent` fill, white 16px/500, 15px padding, 16px radius, full width | `brightness(1.08)` | `scale(0.97)` | The single **Save** at the foot of a sheet |
| CTA gradient | `btn cta` | `--cta-gradient-bg`, 1px `--cta-gradient-border`, accent glow (`--cta-gradient-shadow`) | `--cta-gradient-bg-hover` | `scale(0.97)`, press shadow | Page-header primary action |
| CTA secondary | `btn cta-secondary` | `--cta-secondary-bg`, 1px `--cta-secondary-border`, 600 weight | `--cta-secondary-bg-hover` | `scale(0.97)` | Secondary header action |
| Ghost | `btn ghost` | No fill, `--accent-2` text | brightness | `scale(0.97)` | Tertiary in-sheet action |
| Danger | `btn danger` | `--red-soft` fill, `--red` text | brightness | `scale(0.97)` | Delete or cancel a record. Always confirm first |
| Link | `link-btn` (`plain` = muted) | Text only | — | — | Inline text actions |
| Icon | `header-btn` (`back-btn` = back) | 40px circle, `--card`, 1px `--stroke`, `--shadow-1` + `--hairline` | brightness | `scale(0.9)`, `--card-press` | Toolbar icons. Needs an `aria-label` |

States common to every button:

- **Focus:** the global `:focus-visible` style: a 2px `--accent-2` outline, 2px offset, 8px rounding. Never remove it.
- **Disabled:** `:disabled`, opacity 0.55, `cursor:not-allowed`, and no hover change (`.btn:disabled` and its `:hover` overrides). Never hide a disabled primary action; disable it and say why nearby.
- **Loading:** an 18px `.spin` inside the button. Keep the button's width (no layout jump) and disable it.

Combinations:

- **Home Create:** `home-action cta-solid` (Button 1) inside `.home-create`.
- **Home uploads:** `home-action cta-outline` (Button 2).
- **Sheet add row:** `btn secondary` (Button 4) with a leading `+` icon.
- **Show travel types:** a horizontal row of Button 3 chips. **All** comes first, then one chip per travel type that has journeys, then a **+** chip that opens the add-travel picker.
- **One primary per view.** A sheet has exactly one `btn`, a page header at most one `btn cta`.
- Never stack `cta-outline` and `cta-solid` on one control.

### 5.2 Inputs

Classes: `.input`, `.textarea`, `select.input`, wrapped in `.field` with a `<label htmlFor>`.

- **Default:**
  - `--card` fill, 1px `--stroke` border, 14px radius, 13px × 14px padding
  - **16px** text (smaller text makes iOS zoom the page)
  - placeholder in `--text-3`, caret in `--accent-2`
- **Hover:** no change. Inputs don't react to hover.
- **Focus:** border goes `--accent`, fill goes `--card-2`, `outline:none` (the border is the indicator), no glow.
- **Disabled / read-only:** opacity 0.55, no focus border. Read-only values that look like text should be rendered as text, not as a disabled input.
- **Error:** border `--red`, with a 13px `--red` message under the field. Don't rely on a red border alone.
- **Textarea:** `resize:none`, min-height 90px, line-height 1.45.
- **Pairs:** `.row-2` puts two fields side by side with a 12px gap. Stack them at ≤380px.
- **Dates and times:** write a normal `<input type="date">` or `type="time"` inside a sheet. `enhanceDateTimeFields` (in `src/engine/app.ts`) makes it read-only and opens the app's own picker (`.dt-picker`) instead of the browser's. Display dates with the engine's `fmtDate` helpers, never `toLocaleDateString` ad hoc.

### 5.3 Cards

Classes: `.card` (`.tap` makes it pressable, `.flush` has no padding and clips its children).

- **Default:** `--card` fill, 1px `--stroke`, 16px radius, 18px padding, **no shadow**.
- **Hover** (pointer devices, `.card.tap` only): background `--card-press`.
- **Pressed:** `scale(0.978)` + `--card-press`, 180ms `--ease`.
- **Focus:** the global focus ring. Clickable non-button elements must use `clickableProps` (`src/components/clickable.ts`) so they get `role="button"`, `tabIndex=0` and Enter/Space handling.
- **Disabled:** cards are not disabled. Show the reason inside the card instead.
- **CTA header bar:** section cards that need a title band use `.show-cta-head` (`--cta-gradient-bg` with a 1px `--cta-gradient-border` bottom). Use it on:
  - show-page accordion heads (`.show-group-head`, `.show-subsection-head`)
  - venue mini heads (`.show-adv-mini-head`)
  - timeline block titles
  - the stay card top row
  - contact bucket heads (`.show-contacts-bucket-head`)
  - every journey card (`.flight-card-flight`)
  - **not** on home widget headers (`WidgetHead`): those are a 32px `--accent-soft` icon tile and the widget's name at 16px/700 over a 1px `--stroke` line, with no band. One accent for every widget, flat rows inside, no boxes within the card. Only the first widget on the page, whichever it is, has the soft violet glow. The user's order is fixed: widgets fill rows in that order and stretch to fill the width (`src/home/widgetOrder.ts`), and never move because of show data. Keep header extras short so the name never gets cut off on a phone
  - **not** on Live tour: it uses the home widget parts (`widgetKit.tsx`) in `.card.tour-card`, with the violet glow on the first card only
  - on the show overview (`.show-brief`), only the timeline: the readiness, contacts, notes and files panels stay plain
- **Travel subsection headers** (Flights, Ground transport, Trains…) use the flat chip surface of `.show-qa-chip` instead.
- **Empty states:** `.empty` holds a 74px gradient icon tile, a 17px/600 `--text-2` title, a 14px/1.5 explanation and at most one `btn`. `.empty-inline` is the compact version used inside cards.
- **Intro tips:** `.page-intro` (accent-soft gradient, 22px radius). They are dismissable per screen and never block content.

### 5.4 Tables & lists

Operate has **no HTML `<table>` UI**. Tabular data is shown as **lists of rows**, which read well on a phone and still scan on desktop.

- **Structure:** a `.list` inside a `.card.flush`. Each `.row` holds a `.ic` (38px tile, 11px radius), then `.body` (`b` title + `span` meta), then `.trail` (right-aligned value).
- **Default row:** 14px × 16px padding, a 1px `--stroke` divider between rows, none after the last.
- **Hover** (pointer): `--card-press`. **Pressed:** `--card-press`. **Focus:** the global ring (rows are clickable, so use `clickableProps`).
- **Numbers:** right-aligned in `.trail`, `tabular-nums`, 13px `--text-3`. Make it `--text` when the value is the point of the row (e.g. an amount).
- **Grouping:** above each group, a caption-style label (12px, 500, uppercase, +0.05em, `--text-3`), e.g. month headers in `.shows-month`.
- **Desktop key/value rows** (e.g. venue details at ≥900px): the key goes left and grows; the value goes right with a max width of 58%, right-aligned, baseline-aligned.
- **If a true data table is ever needed** (e.g. an invoice line-item view on desktop):
  - Same tokens as rows: 13px `--text-3` uppercase header, 14px × 16px cells, 1px `--stroke` row dividers, no zebra stripes, no vertical borders, `--card-press` row hover.
  - Numeric columns right-aligned and `tabular-nums`.
  - Below 900px, collapse it into rows.

### 5.5 Modals (sheets & dialogs)

Open them with `openSheetReact(title, kind, props)`. Do not build one-off overlays.

| | Phone (≤899px) | Desktop (≥900px) |
| --- | --- | --- |
| `.sheet` (default) | Bottom sheet: `--bg-elev`, 26px top corners, 1px `--stroke-strong` top edge, max 94dvh, grabber 38×5px, shadow `0 -16px 40px rgba(0,0,0,.45)` | Centred dialog: `min(520px,90vw)`, max 85vh, `--radius-lg` (28px), 1px `--stroke-strong`, shadow `0 24px 80px rgba(0,0,0,.55)`, no grabber |
| `.sheet.full` | Full-screen, square corners | Right side panel `min(560px,42vw)`, 1px `--stroke-strong` left edge, shadow `-20px 0 60px rgba(0,0,0,.45)` |
| Scrim `#scrim` | `rgba(0,0,0,.62)` | same |

- **Enter / exit:**
  - Phone: slides up from `translateY(102%)` over 260ms `cubic-bezier(.22,.9,.28,1)`.
  - Desktop dialog: `scale(.96)` + fade to `scale(1)`.
  - Side panel: slides in from `translateX(100%)`.
  - Scrim: fades over 220ms.
- **Header:** `.sheet-head` with the title on the left and close on the right, 6px × 18px padding. Sheets with a section identity may use the `.show-cta-head` band.
- **Footer:** one `btn` (Save) at full width. Secondary actions go above it as Button 4.
- **Keyboard & dismissal (current behaviour):**
  - Esc closes the top layer in this order: viewer, then date picker, then sheet. It does nothing while focus is in an input, textarea or select.
  - Esc on a sheet does what its own close button does: a sheet opened with `closeHandler` runs that handler (e.g. the itinerary review sends its cancellation), and a sheet opened with `scrimClose:false` and no handler (e.g. "Adding to show") stays open.
  - A scrim click closes the sheet.
  - While a sheet is open the page behind does not scroll (`#app.sheet-open #screen{overflow:hidden}`), and heavy `backdrop-filter`s are switched off for smooth motion.
- **Focus:**
  - Every sheet is a `role="dialog"` with `aria-modal` and its title as the label.
  - On open, focus moves to the sheet title. It's the title rather than the first field so phones don't pop the keyboard.
  - When the sheet stack fully closes, focus returns to the control that opened the first sheet (`rememberSheetOpener` / `restoreSheetFocus` in `src/engine/app.ts`). A nested sheet reopening its parent keeps focus inside.
- **Destructive confirms** use a small centred sheet with `btn danger` + `btn secondary`. Never use the browser's `confirm()`.

### 5.6 Supporting components (quick reference)

- **Segmented control** `.seg`: `--card` track, 13px radius, 3px padding and gap; buttons 13.5px/500 `--text-2`; `.on` = `--accent` fill, white label.
- **Toast** `#toast`:
  - `rgba(40,40,48,.94)` with a 20px blur, 1px `--stroke-strong`, 14px radius, 14px/600
  - rises 20px into place over 300ms
  - sits above the tab bar on phones and 28px from the bottom on desktop
  - one line of plain language; actions, if any, go inside it
- **Desktop show page section tabs** `.show-section-nav`:
  - about 46px tall, flat tabs: **Overview**, **Venue**, **Files**…
  - active tab = `--accent` icon + label with a sliding 1px `.show-section-nav-ind` underline, no pill fill
  - only the open panel is shown
  - phones keep the accordion and hide the tabs
- **Icons:**
  - always from `ICON` via `<Icon name size>`: 24×24 viewBox, `stroke="currentColor"`, stroke-width 2, round caps and joins, no fill
  - sizes: 16px inline, 18–20px in buttons, 22–24px in nav
  - icon colour follows text colour unless the icon is an accent tile (`--accent-soft` background + `--accent-2` glyph)

---

## 6. Motion & micro-interactions

Tokens:

| Token / value | Curve or duration | Use |
| --- | --- | --- |
| `--ease` | `cubic-bezier(.2,.8,.2,1)` | Default for colour, background and border changes |
| `--ease-spring` | `cubic-bezier(.34,1.4,.5,1)` | Press-and-release scale on buttons and chips, nav icon lift |
| `--motion-content-duration` | 160ms (with `--motion-content-ease` = `--ease`) | Content entrance (`.fade-in`, `.stagger`): opacity .65→1, `translateY(4px)`→0 |
| Hover / colour | 150–180ms | Background, border and colour on hover |
| Press | 120–160ms | `scale(.97)` buttons · `.978` cards · `.94` chips · `.9` icon buttons |
| Sheet | 260ms `cubic-bezier(.22,.9,.28,1)` | Sheet slide and dialog scale |
| Scrim / fades | 220ms | Overlay fade |
| Toast | 300ms `--ease` | Toast rise and fade |
| Sidebar | 420ms `cubic-bezier(.22,1,.36,1)` (`--sidebar-dur/-ease`) | Desktop sidebar expand and collapse |
| Theme switch | 520ms `cubic-bezier(.22,1,.36,1)` (`--theme-crossfade-*`) | Light/dark crossfade |
| Spinner | 700ms linear, infinite | `.btn .spin` |

**Animate:**

- `transform` and `opacity`, which are GPU-cheap
- `background-color`, `border-color` and `color` on interactive elements
- `max-height` only for accordion folds (300ms `--ease`)

**Never animate:**

- Layout properties (`width`, `height`, `top`, `left`, `margin`, `padding`) on anything that re-renders often.
- Entrance motion after a background sync. Re-renders from sync add `#view.quiet-paint`, which turns off `.fade-in`/`.stagger`. Data appearing in the background must not replay entrance motion.
- Anything over 520ms, or decorative loops. Only spinners loop.

**Rules:**

- **Hover lives inside `@media (hover:hover)`.** Touch devices must never get stuck hover states.
- **Every press gives instant feedback**: a scale or a `--card-press` background within 120ms.
- **Respect `prefers-reduced-motion: reduce`.** A global rule near the top of `styles.css` cuts every animation and transition to near-zero. Components that need a gentler fallback (e.g. keep a ≤150ms opacity fade) add their own reduced-motion block next to their rules.
- **Haptics** (`haptic()`) go only on user-initiated, meaningful moments (save, toggle, drag drop). The engine guards them with `navigator.userActivation`.

---

## 7. AI & developer guardrails (do's & don'ts)

### Do

- **Do** use tokens (`var(--card)`, `var(--s-4)`, `var(--accent)`) for every colour, space and radius. Check the result in **both** themes by toggling `data-theme="light"` before calling UI work done.
- **Do** reuse existing classes from §5. Add a new primitive to this file *before* using it in a feature.
- **Do** design the phone layout (390px) and the desktop layout (≥900px) in the same change. Desktop is a first-class target, not a stretched phone.
- **Do** give every clickable non-`<button>` element `clickableProps`, and every icon-only button an `aria-label`.
- **Do** use `tabular-nums` for times, dates, money, counts and flight numbers.
- **Do** keep inputs at 16px text, and keep every tap target at least 44px (`--tap`).
- **Do** use `--accent-2` for accent-coloured text and small icons in dark mode.
- **Do** truncate long names with ellipsis inside `min-width:0` flex children.
- **Do** write UI copy in plain, short sentence case ("Add flight", "Nothing on today's schedule"). Status words beat status colours.

### Don't

- **Don't** hard-code hex or rgba colours in components. The only exceptions are `#fff` labels on accent fills and the existing token definitions.
- **Don't** use pure `#000000` or `#ffffff` as a surface. Dark surfaces start at `#0a0a0c` and light surfaces are `#FFFFFF` only via `--card`/`--bg-elev`. (`#000` inside mask gradients is fine; it is never painted.)
- **Don't** put drop shadows on cards or rows in dark mode. Use the 1px `--stroke` border. Shadows are for floating layers (sheets, dialogs, toasts, menus) and the CTA glow only.
- **Don't** use `--accent` (`#6E35F7`) for small text or thin icons on dark backgrounds (3.3 : 1).
- **Don't** use `--pink`, `--teal` or `--yellow` as text, or any status colour as decoration.
- **Don't** add font families (no JetBrains Mono, no serif), weights outside 400–700, or sizes outside the §3 scale.
- **Don't** add an icon library (Lucide, Heroicons, Font Awesome). Add new glyphs to `ICON` in the same 24px, 2px-stroke, round-cap style.
- **Don't** add Tailwind, CSS-in-JS or component-library styling. Styles live in `styles.css` under the matching section.
- **Don't** write hover styles outside `@media (hover:hover)`, or remove `:focus-visible` outlines.
- **Don't** stack two primary actions in one view, or combine `cta-outline` and `cta-solid` on one control.
- **Don't** build ad-hoc overlays, `alert()` or `confirm()`. Use sheets via `openSheetReact`.
- **Don't** open the browser's own date/time picker (let `enhanceDateTimeFields` take over) or use locale-default date formatting. Use `fmtDate`.
- **Don't** add new inline `onclick="…"` HTML in engine templates. New interactive UI is React with real handlers. (Existing inline handlers are being migrated away.)
- **Don't** animate layout properties, replay entrance animations on background sync, or ship motion without a reduced-motion fallback.
- **Don't** change the show page's section names or the per-screen intro tips without the product owner asking. Both are deliberate.
