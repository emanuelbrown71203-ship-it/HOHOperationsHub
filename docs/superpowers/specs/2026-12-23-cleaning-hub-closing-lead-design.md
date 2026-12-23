# Cleaning Hub that works like the closing lead's list (1.15.0)

**Why.** The closing lead's checklist says "Today's PM Cleaning and 1 Monthly Cleaning". The hub listed everything due, so it
didn't match how closing works. Approved by the owner on 2026-12-23.

**Goals**
- The hub has two numbered parts: 1 today's PM cleaning, 2 one monthly cleaning (pick one; it leaves until next month).
- Same look as a checklist (ring, headings, rows). The same two parts sit under the checklist line that opens the hub.
- That line checks itself off when both parts are done, and can't be checked by hand while cleaning is left.
- Setup: each task is "PM cleaning" with days, or "Monthly". How many monthly ones a night needs is a setting.

**Not in scope.** Inventing cleaning tasks (the owner sends the real lists); bringing back the removed starter tasks.

**Approaches**
1. *A `monthly` mark on the task plus a nightly number* (picked): one rule, shared by every count.
2. Treat `every_days >= 28` as monthly: no new column, but "every month, on a Tuesday" already means something else.
3. Build the hub out of a real checklist: loses photos per task, the crew record and points.

**Rules (builder's calls)**
- Done this calendar month = gone until the 1st. Counts use `tonight()` in `src/lib/useCleaning.ts`, nowhere else.
- A checklist with a cleaning line shows all the cleaning of its shift; the line is what counts in the ring.
- Crew record: a night short of its monthly cleaning counts the next one on the list as missed ("Monthly cleaning").
