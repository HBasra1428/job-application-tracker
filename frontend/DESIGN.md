# Design: the marked-up notebook

**Subject:** a personal tracker for a student hunting co-ops, internships and new-grad roles.
**Audience:** first, recruiters opening the live demo from a portfolio; then the job seeker using it every day.
**Primary job:** answer "what needs me today?" in one glance, then make updating an application quick.

## Concept

A notebook someone has gone over with a pen. The home page opens with a short **written brief** built from your data ("Interview with RBC tomorrow… Two emails to look at, and Wealthsimple has gone quiet for 29 days"), set huge in white on a field of ballpoint blue. **Pen marks** are drawn on it from the data: a yellow loop around the emails that need you, a yellow underline under the application that has gone quiet. In the table, a red pen strikes through rejected and ghosted companies. The marks are the one memorable thing; everything below the band stays calm, on white paper.

## Colour

| Name | Light | Dark | Use |
|---|---|---|---|
| Ink band | `#3A2FD8` | `#2E25B8` | full-width colour fields: the header and every page head |
| Band soft | `#D6D3FF` | `#CFCBFF` | secondary text on the band |
| Highlighter | `#FFD43B` | `#FFD43B` | pen loops and underlines, the Inbox count, "quiet for N days"; text on it is always `#1E2233` |
| Red pen | `#D7263D` | `#FF6B6B` | strikes through closed applications |
| Paper | `#FCFCFA` | `#13141D` | everything below the band |
| Ink | `#1E2233` | `#E9EAF2` | text on paper, primary buttons |
| Soft ink | `#5B6175` | `#A4A8BA` | secondary text |

Links on paper are band blue (`#3A2FD8` / `#AAA4FF`). Offer is green (`#1F7A4D` / `#6FD49C`). On the band the tokens flip to white ink, so the same components work there (buttons become white pills with blue text). Every text pair passes WCAG AA in both themes: white on band is 8:1 and 10:1, band soft on band 5.7:1 and 7:1, ink on highlighter 11:1.

## Type

- **Bricolage Grotesque** (variable, bundled locally) sets the brief, page titles and section headings: heavy (700), narrowed to 76–88% width, tight leading. Its slightly irregular shapes sit well next to hand-drawn marks. The brief runs 38–76px depending on screen width; page titles 56px (38px on phones).
- **Public Sans** (bundled locally) sets the interface: labels, tables, forms, buttons, with tabular figures for dates and counts.
- UI scale: 13 / 15 / **16 base** / 19 / 22. Sentence case everywhere: no all-caps labels, no eyebrows.

## Pen marks

A `Pen` component draws one SVG stroke over its text: `circle` (needs you), `underline` (gone quiet), `strike` (closed). The words always carry the meaning; the marks are hidden from screen readers. On the brief and the sign-in sample they draw themselves once as the page loads, one after another. That is the only motion that isn't a response to you. The other motion: when you move an application to a new status, its ticks fill in one by one. "Reduce motion" in your OS turns both off and shows the final state.

## Status

The word plus a checklist of four ticks (Applied, OA, Interview, Offer), filled up to the current stage. Rejected and Ghosted show a ✕, and in the table the company is struck through in red.

## Layout

Left-aligned throughout. The header and each page head form one continuous blue band; content sits on paper below it.

```
████████████████████████████████████████████████████████████████
█ Job search notebook  Today  Applications  Inbox 2    Light  you  Log out █
█ Thursday, December 17                                          █
█ Interview with RBC tomorrow,                                   █
█ and two more dates this week.                                  █
█ (Two emails) to look at, and Wealthsimple                      █
█ has gone quiet for 29 days.  ‾‾‾‾‾‾‾‾‾‾‾‾                       █
████████████████████████████████████████████████████████████████
 Coming up
 Fri 18   Interview   RBC, Software Developer Co-op     3:54 AM, Final round
 Needs a nudge
 Wealthsimple, Full Stack Co-op            quiet for 29 days
 Where things stand
 Saved 0  Applied 3  OA 2  Interview 2  Offer 1  Rejected 2  Ghosted 1
```

- **Today:** the tall band holds the brief; the lists below stay in a 720px reading column.
- **Applications:** title and count on the band, then filters and a ruled table on paper.
- **Application page:** company, role and status line on the band; history log and details below.
- **Inbox:** title and a one-line explanation on the band; emails to review read like letters below.
- **Sign-in page:** the left half is all band (headline and a marked-up sample brief); the right half is paper with a blue **Try the demo** button, then log in and sign up.

## Avoided on purpose

- **The usual generated-page defaults:** cream and terracotta, near-black with one neon accent, card grids, big-number stat rows, all-caps eyebrows, monospace labels, gradients, "→" on links.
- **Fraunces and other trendy display serifs**, my first instinct for "more personality"; replaced with a grotesque that matches the pen marks.
- **A gradient hero.** The band is one flat ink colour, like a printed spot colour.
