## Computer Science Progression Tracker

## Running it

Requires Node 20+.

```sh
npm install
npm run dev        # http://localhost:5173
npm run build      # production build in dist/
npm run preview    # serve the build
npm test           # unit tests
```

All data is stored in your browser's `localStorage`. Use **Export backup** in the footer to download
a JSON backup, and **Import backup** to restore it (on another browser or machine, too).

## How it's organised

| Page | What it does |
| --- | --- |
| **Roadmaps** (`/`) | One horizontal timeline per pillar, stacked. Each resource is a start ● and a finish ◆, joined by a progress bar for resources with chapters (or other parts: projects, labs, topics…). Click or drag the bar, or use the arrow keys, to set how far you've got; hovering shows which chapter you're pointing at. The overview shows only what you have on the go in each pillar (branching off side by side, as many at once as you like) plus the next resource after it; finished and later resources collapse into "✓ N done" / "+N more" links. A pillar's own page shows its full roadmap: finished on the left, in progress in the middle, the rest on the right. A pillar split into tracks gets one lane per track — Algorithms & DS runs LeetCode alongside the books and courses. Below the timelines, the **web** shows how the pillars relate: lines turn solid once both ends have progress, and red threads are resources of yours that build more than one pillar. |
| **Pillar** (`/pillar/:id`) | The pillar's roadmap, plus the editable list of resources behind it (order, link, track, linked book or number of parts and their names, other pillars it builds). Progress on a book-linked resource is the book's chapter progress, so ticking chapters here and logging reading in the book log stay in sync. Also: connections to other pillars, the book you're on, links and notes. Algorithms & DS has a LeetCode snapshot and the implement-from-scratch checklist. Each pillar has an icon, picked when you add or rename it. |
| **Schedule** (`/schedule`) | Time blocks per weekday, each optionally tagged with a skill. Today's view marks the block on now and lets you tick blocks off. Also shows weekly hours per skill and a streak. |
| **Problems** (`/problems`) | The NeetCode 150 plus your own problems from any platform: LeetCode, WhiteBox, Codeforces, AtCoder, CSES, CodeChef, HackerRank, Kattis, Advent of Code, Project Euler or any other link. Toggle which topics you've learnt, draw a random problem from them (from one platform if you like), and rate every attempt Easy / Good / Hard / Failed, optionally with the minutes it took. **Log a problem** takes a pasted link or a title and rates it in one step, adding it if it’s not on the list yet. Topics cover the NeetCode roadmap, competitive programming and systems. |
| **Mistake log** (`/problems/mistakes`) | Every Hard or Failed rating opens a quick prompt: how it ended, what tripped you up (tap any of nine categories) and one line in your own words: the insight you missed or what you'd do differently. All optional, Skip is one click. The page shows which mistakes come up most, which topics they cluster in, whether each is getting rarer (per 10 attempts, so practising more doesn't look like getting worse), a weekly reflection and a mixed practice set. |
| **Books** (`/books`) | Book log with shelves (reading, up next, finished, set aside). Log reading sessions with the chapter reached, minutes and a note. |

**Link lookup:** LeetCode links fill in the title, difficulty and topic (via public mirrors of its API, as leetcode.com blocks
calls from other sites). Codeforces links do too, from its public API. AtCoder links fill in the title and estimated rating, from
AtCoder Problems. WhiteBox and the rest can't be read from the browser, so check the title and choose the topic and difficulty
yourself. Platforms keep their own difficulty scale (a Codeforces rating, WhiteBox's Easy to Glitched), coloured by the rough
Easy / Medium / Hard equivalent. To add a platform, add an entry to `src/lib/platforms.ts`.

**Review queue:** anything rated Hard or Failed comes back at the top of the Problems page after 1 day, then 3 days,
1 week, 2 weeks, 1 month and 2 months; passing the 2-month review takes it off the list. Re-solve it before peeking: only the
mistake categories show up front, and your written note appears once you've rated the attempt. Failed sends it back to 1 day
(and lets you update the note), Hard steps it back one interval, Easy/Good moves it on. Re-solving before it's due doesn't
count. The schedule is worked out from your attempts, so deleting an attempt or restoring a backup keeps it right.

**Draw modes:** *Smart* weights problems you haven't seen or last rated hard/failed (and ones you haven't touched
in a while), leans toward topics where your logged mistakes cluster, and is less likely to repeat the topic you just drew. *Unseen*, *Review* (last rated hard or failed) and *Any* are plain filters.

### Code layout

```
src/
  data/        seed data: pillars, roadmaps & connections, chapter titles, NeetCode 150, problem topics, checklists, story themes, sample schedule
  lib/         pure helpers (skill levels, schedule maths, random picker, problem platforms and lookups, formatting, selectors)
  components/  shared UI (roadmap timeline, skill web, resource list, level meters, checklist, story bank, cover, reading form…)
  pages/       one file per route
  store.ts     zustand store, persisted to localStorage
  styles.css   design tokens and all styles
```
