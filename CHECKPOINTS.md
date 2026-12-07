# UI checkpoints

Named snapshots of layout/UI. When the user asks to **return to checkpoint 1** (or **checkpoint one**), restore the state described below — do not keep newer experimental layout unless they say otherwise.

---

## Checkpoint 1

**Name:** Checkpoint 1  
**Meaning:** Show detail **section groups** (Travel, Stay, Venue & show day, Contacts, Day prep, Attachments, Fee & deal) are a **single vertical stack on all screen sizes**, including desktop. No horizontal tile grid for section pickers.

### What Checkpoint 1 includes (show page macro layout)

- `.show-detail .show-groups` uses only the base rule: `display:flex; flex-direction:column; gap:10px; margin-top:12px;`
- **No** desktop-only grid on `.show-groups` inside `@media (min-width:900px)` (no `repeat(auto-fill, minmax(172px, 1fr))`, no `.show-group.open { grid-column: 1 / -1 }`, no compact vertical tile heads for closed groups).
- `DESIGN.md` has **no** “Show detail (desktop ≥900px)” section about horizontal section tiles.

### What Checkpoint 1 does *not* roll back

Other work from the same period stays as-is unless the user asks to revert more: travel chip row (All / types / +), unified journey cards (`.flight-card-flight`), flight **Flight No.** in trip info, add-travel picker fixes, Other menu portal, etc.

### How to restore Checkpoint 1

1. In `styles.css`, inside `@media (min-width:900px)`, **remove** the block commented `Show detail — horizontal section tiles; expanded group full width below` (rules targeting `.show-detail .show-groups` and `.show-detail .show-group:not(.open)` / `.open`).
2. In `DESIGN.md`, **remove** the “Show detail (desktop ≥900px)” section (section groups tile grid).
3. Bump `styles.css?v=` in `index.html` if you changed CSS.
4. Confirm on a wide viewport: sections are full-width rows stacked vertically, same as phone.

### Recorded when

2026-12-07 — immediately before experimenting with horizontal desktop section tiles (cache ~v551 introduced that experiment).