# Operate design reference

Use these **names in chat and UI copy reviews** so we mean the same control everywhere.

## Buttons

**Short names (use in chat):** **Button 1** = solid accent chip · **Button 2** = chip outline · **Button 3** = filter chip · **Button 4** = sheet secondary bar.

| Name | Also called | CSS classes | Look & use |
| ---- | ----------- | ----------- | ---------- |
| **Button 1** | Solid accent chip (chip solid) | `cta-solid` (+ `home-action` for Home pill sizing) | Filled purple, **white label**; on hover **lighter purple** (accent mixed toward white), label stays white. Home **Create**. |
| **Button 2** | Chip outline | `cta-outline` or `home-action` | Purple **ring**, clear inside; **fills solid purple on hover**. Home uploads, widgets. |
| **Button 2 muted** | Chip outline muted | `cta-outline secondary` (+ `home-action` for Home sizing) | Purple ring; body-colour label; no fill on hover. |
| **Button 3** | Filter chip | `chip cta-filter-chip` | Grey idle; purple border on hover; `.on` = purple ring + white label (dark), **black** label (light). |
| **Button 4** | Sheet secondary bar | `btn secondary` or `.show-subsection-head.is-btn4` | `var(--card-2)` fill, `1px` `var(--stroke)` border, **body text** colour, no purple glow. Full-width bar in sheets (e.g. **+ Add flight**). On show pages, **Flights** / **Ground transport** subsection headers use `.show-subsection-head.is-btn4` (same look, with Add + chevron inside). Slight brighten on hover. Not the purple **Save** footer (`btn`). |
| — | Sheet primary | `btn` | **Legacy** full-width purple bar at bottom of sheets (“Save”). Plain fill + brightness hover — not Button 1. |
| — | CTA gradient | `btn cta` | Purple gradient into card. Page headers. |
| — | CTA secondary | `btn cta-secondary` | Softer gradient wash. |
| — | Ghost | `btn ghost` | No fill; accent text. |
| — | Danger | `btn danger` | Red destructive. |
| — | Link | `link-btn` | Text-only (`plain` = muted). |
| — | Icon | `header-btn` | Square toolbar icon. `back-btn` = back. |

### Combinations

- **Home Create:** `home-action cta-solid` (**Button 1**) inside `.home-create`.
- **Home uploads:** `home-action cta-outline` (**Button 2**).
- **Sheet add row:** `btn secondary` (**Button 4**) with a leading `+` icon — e.g. flight list **Add flight**.
- **Travel subsection header:** `show-subsection-head is-btn4` (**Button 4**) — **Flights**, **Ground transport**.
- Do not stack `cta-outline` and `cta-solid` on one control.

### Tokens (buttons)

- Purple fill / ring: `var(--accent)`, Button 1 hover: `color-mix(in srgb, var(--accent) 78%, #fff)`.
- CTA gradient: `--cta-gradient-bg`, hover `--cta-gradient-bg-hover` (see `:root` in `styles.css`).

## Typography & colour

- UI font: `var(--font)` (system stack, SF on Apple).
- Text: `var(--text)`, `var(--text-2)`, `var(--text-3)`, titles `var(--text-title)`.
- Surfaces: `var(--card)`, `var(--stroke)`, `var(--accent-soft)`.

Add new primitives here before introducing one-off classes in features.