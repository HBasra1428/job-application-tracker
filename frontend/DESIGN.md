# Design system: dense console

The UI rules for the tracker. Change tokens in `src/index.css`, not in components.

## Direction

- **Style:** dense data console, flat. Borders, no shadows or gradients. Compact rows; more on screen at once.
- **Palette:** teal is the brand and interactive colour (primary buttons, links, focus ring, active nav). Orange means "needs attention" (Inbox review count, the "No reply 21d+" flag). It is never a second button colour.
- **Theme:** light and dark, designed together. They follow the OS by default; a System / Light / Dark switch in the sidebar overrides that, saved in `localStorage`.
- **Type:** Inter (variable, bundled with `@fontsource-variable/inter`, no Google requests).
- **Icons:** Phosphor (`@phosphor-icons/react`), regular weight, 16px inline and 20px in nav. Decorative icons next to text are `aria-hidden`.
- **Status:** coloured dot + text label. Colour is never the only cue.

## Colour tokens (all pairs checked against WCAG AA)

| Token | Light | Dark | Check |
|---|---|---|---|
| `--bg` | `#F6F8F8` | `#0B1413` | |
| `--surface` | `#FFFFFF` | `#101C1B` | |
| `--surface-2` (hover, inset) | `#EEF3F2` | `#162625` | |
| `--border` | `#D6E1DF` | `#27403E` | |
| `--text` | `#0F2422` | `#E3EFEE` | 16.2 / 14.8 : 1 |
| `--muted` | `#4B5F5D` | `#9BB0AE` | 6.8 / 7.7 : 1 |
| `--primary` | `#0F766E` | `#2DD4BF` | 5.5 / 9.4 : 1 |
| `--on-primary` | `#FFFFFF` | `#042F2E` | 5.5 / 7.8 : 1 |
| `--accent` (attention) | `#C2410C` | `#FB923C` | 5.2 / 7.7 : 1 |
| `--danger` | `#B91C1C` | `#F87171` | 6.5 / 6.3 : 1 |

The palette tool suggested orange `#EA580C`. It's darkened to `#C2410C` because white text on `#EA580C` is only 3.6:1.

Status dots (at least 3:1 against the surface in both themes; all measured 4.8:1 or more):

| Status | Light | Dark |
|---|---|---|
| Saved | `#64748B` (hollow ring) | `#94A3B8` |
| Applied | `#2563EB` | `#60A5FA` |
| OA / Assessment | `#7C3AED` | `#A78BFA` |
| Interview | `#B45309` | `#FBBF24` |
| Offer | `#15803D` | `#4ADE80` |
| Rejected | `#DC2626` | `#F87171` |
| Ghosted | `#78716C` | `#A8A29E` |

## Type and spacing

- Sizes: 12 (labels, table headers) / 13 (secondary) / **14 base** / 16 (card titles) / 20 (page title) / 24 (stat numbers). Inputs are 16px below 768px so iOS doesn't zoom.
- Weights: 400 body, 500 labels and nav, 600 headings and numbers. Line height 1.5 for body text, 1.25 for headings. `tabular-nums` on every count and date column.
- Spacing on a 4px grid: 4 / 8 / 12 / 16 / 24 / 32. Table rows are about 36px tall. Controls are 32px tall on desktop and 40px below 768px, so they're easy to tap.
- Radius: 6px for controls, 8px for cards.
- Motion: 120ms colour and background transitions only. `prefers-reduced-motion` turns them off.

## Layout

- **1024px and up:** fixed 220px left sidebar with the brand, nav (Dashboard, Applications, Inbox plus the pending count), then the theme switch, the user's email and Log out, set apart at the bottom. Content is capped at 1280px wide.
- **Below 1024px:** the sidebar turns into a top bar with the same items; nav labels stay visible. No horizontal scroll at 375px, and tables scroll inside their own box.
- The demo banner sits at the top of the content area.
- Focus rings stay visible (2px teal, 2px offset). There's a "Skip to content" link.

## Pages

- **Dashboard:** a row of key numbers (Applications, Response rate, Upcoming this week, No reply 21d+). Then a **pipeline bar**: one stacked bar of statuses, each segment a link to the filtered list, with a compact row of count tiles under it. Then Upcoming and No reply side by side.
- **Applications:** the title with a result count and the Add button. One filter toolbar (search with icon, status, applied from and to). A dense table: Company, Role, Status, Applied, Location, Last update (days).
- **Application detail:** a back link, then a header with company, role, status and Edit / Delete (Delete set apart, in the danger colour). On the left: details, then the status actions and history timeline (history dots in status colours). On the right: deadlines and interviews.
- **Inbox:** two columns on desktop, the paste form on the left and the review queue on the right. The processed-emails table goes underneath.
- **Login:** a centred card with the brand mark and Log in / Sign up, with Try the demo below.

## Not doing

Skeleton loaders (the API is local and fast), bulk edit, charts beyond the pipeline bar, animations beyond hover and colour.
