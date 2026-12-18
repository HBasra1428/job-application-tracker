# Design: the job-search notebook

**Subject:** a personal tracker for a student hunting co-ops, internships and new-grad roles.
**Audience:** first, recruiters opening the live demo from a portfolio; then the job seeker using it every day.
**Primary job:** answer "what needs me today?" in one glance, then make updating an application quick.

## Concept

A well-kept notebook rather than a dashboard. The home page opens with a short **written brief**, two or three plain sentences built from your data. For example: "Interview with RBC on Friday. Two emails to look at, and TD Bank has gone quiet for 23 days." The brief is the one bold element. Everything around it stays quiet: lists on paper, separated by space and a few rules, with no grid of cards.

## Colour

| Name | Light | Dark | Use |
|---|---|---|---|
| Paper | `#FCFCFA` | `#121722` | page |
| Sunk | `#F2F3F0` | `#1A2030` | inputs, hovered rows, pasted email text |
| Ink | `#1B2A4A` | `#E6E9F0` | text, primary buttons (fountain-pen navy, not black) |
| Soft ink | `#566079` | `#A3ABBD` | secondary text, closed applications |
| Blue | `#2B4ACB` | `#9DB2FF` | links, focus ring |
| Highlighter | `#FFE45C` | `#5A4B00` | marks the things that need you, like a highlighter swipe behind the text |

Offer is green ink (`#1F7A4D` / `#6FD49C`) and errors are red (`#B3261E` / `#FF8A80`). Every text pair is 5:1 or better in both themes; ink on highlighter is 11:1 light and 7:1 dark. There's no rainbow of status colours.

## Type

- **Newsreader** (variable serif with optical sizes, bundled locally) sets the brief, page titles, company names and section headings. Its text cut makes the sentences read like writing, not a display stunt.
- **Public Sans** (bundled locally) sets the interface: labels, tables, forms, buttons. It has tabular figures for dates and counts.
- Scale, from *The Elements of Typographic Style*: 13 / 15 / **16 base** / 20 / 26 / 40. The brief is 40px with a 1.2 line height. Body text is 16px with a 1.55 line height. All headings are sentence case: no all-caps labels, no tracked-out eyebrows.
- Reading width: the brief and the inbox text stay under about 65 characters wide.

## Status

Status is the word plus a small **checklist of four ticks** (Applied, OA, Interview, Offer), filled up to the current stage, like ticking boxes in a notebook. Saved has none filled. Rejected and Ghosted show the word in soft ink with a ✕. The ticks are decoration for screen readers, because the word is always there.

## Layout

Everything is left-aligned. A slim header holds the wordmark, text tabs (Today, Applications, Inbox 2) and, on the right, the theme switch and account. There's no sidebar.

```
Job search notebook     Today  Applications  Inbox 2          ◐   demo@…  Log out
────────────────────────────────────────────────────────────────────────────────
Wednesday 17 December

Interview with RBC on Friday.
Two emails to look at, and TD Bank                         ← brief, Newsreader 40
has gone quiet for 23 days.

Coming up
Fri 18   Interview   RBC, Software Developer Co-op          Final round, panel
Sun 20   Deadline    TD Bank, Data Engineering Co-op        HackerRank OA due

Needs a nudge
▓Wealthsimple, Full Stack Co-op▓   quiet for 29 days          Mark ghosted

Where things stand
Saved 1   Applied 3   OA 2   Interview 2   Offer 1        Closed 3
64% of your applications have had a reply
```

- **Today:** one reading column about 720px wide.
- **Applications:** a wider column (1080px). A plain table divided by rules, with no box around it. Each company name links to its page.
- **Application page:** the company in Newsreader 40px with the role under it. "Interview since 26 Nov" and the next moves as buttons. The main column holds the history as a dated log (it really is a sequence, so a timeline fits). The side column holds details and upcoming dates.
- **Inbox:** "Paste an email" as a roomy writing area. Each email waiting for review reads like a letter: sender and subject, then one sentence ("Looks like an interview invite for Arcurve, 81% sure") and the controls on one tidy row.
- **Login (the first impression for recruiters):** two columns. On the left, a line in Newsreader ("Every application and every reply, in one notebook") above a small real-looking sample brief. On the right, **Try the demo** as the main button, with log in and sign up beneath it.

```
┌──────────────────────────────────┬──────────────────────┐
│ Every application and every      │  [ Try the demo ]    │
│ reply, in one notebook.          │                      │
│                                  │  Log in              │
│  "Interview with RBC on Friday…" │  Email ____________  │
│   (sample brief, soft ink)       │  Password _________  │
│                                  │  Log in  ·  Sign up  │
└──────────────────────────────────┴──────────────────────┘
```

## Principles

1. Sentences before numbers. Say what's happening ("TD Bank has gone quiet for 23 days"), not just how many.
2. Yellow highlighter means something needs you. It's used only for that.
3. Structure comes from space and type, with rules only between rows of a list. No cards, shadows or gradients.
4. Controls are plain and clearly clickable. Inputs keep a full border, because underline-only inputs are hard to spot. Primary buttons are ink-filled. Pill-shaped buttons, 4px inputs.
5. Motion only answers your actions (a row you just changed briefly holds the highlighter). Reduced-motion settings turn it off.

## Avoided on purpose

- **The usual generated-page defaults:** a cream background with terracotta, a dark background with one neon accent, a card grid, a row of big-number stats, all-caps eyebrow labels, small text in a monospace font, "→" on links.
- **Trendy display serifs** (Fraunces, Instrument Serif), because they read as template.
- **Rainbow status dots**, replaced by ticks and words.
