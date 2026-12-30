# HOH Operations Hub

A web app for Heart of House (HOH) operations: **shift handoffs with photos**, **ratings of the previous shift** recorded as **HOH Lead scores**, **kitchen notes**, **checklists**, and a **waste log**. Data is shared live across every device (kitchen tablet, phones, office computer).

Built with React + Vite + TypeScript on a Supabase (Postgres) backend.

## Features

- **Home**: for anyone allowed to see lead scores, the **lead score record comes first** (store average, each HOH Lead's last-30-day score, the latest rating). Then the current shift (AM or PM), the **focus of the week**, **shoutouts** for HOH Leads, the shift handoff status, and pinned kitchen notes.
- **Shift handoff**: each shift rates the one before it. A strip at the top shows who rates whom (Mon PM ← Tue AM ← Tue PM), then two numbered steps: **1. When you come in**, rate how the shift before left the kitchen (1 to 5 stars, credited to the HOH Lead who ran that shift); **2. Before you leave**, take pictures (required) and leave notes for the next shift. Shifts are always named by day and shift. Closed days are skipped (Setup → Store name & shift times), and the lead's name can be left off the rating card (Setup → Shift Handoff & ratings).
- **Cleaning on checklists**: a cleaning task can repeat on certain days of the week and show on HOH Lead checklists; checking it off in one place checks it off in the other (Setup → Checklists or Cleaning tasks). A checklist task can also have a button that opens the Cleaning Hub, Waste Log or Shift Handoff).
- **Closing leads**: 4 to 5 hand-picked people (HOH Leads or not) with the nights they can close. One person closes each night and does all of that day’s cleaning (or one person per area), two parts of the night (6 to 8, 8 to close), a picture of every finished task, written expectations and consequences, and a done/missed record that only directors and admins see (Setup → Cleaning crew).
- **Back-end question**: the Waste Log asks if each item is already entered on the back end, and each entry can be marked later (switch in Setup → Waste Log).
- **Position to-do lists**: each position has a typed to-do list next to the photo or PDF of its paper checklist (Setup → Position checklists), under the same parts of the day as the checklists. A to-do in a part of the day is done once a day; one marked "Any time" starts fresh every shift.
- **Closing Lead page**, in the order of the night (cleaning, closing, before you leave): that day's closing checklist, tonight's cleaning, the closing expectations and what's left before leaving, all on one page (Setup → Closing Lead page; its checklist in Setup → Closing Lead checklist). The general Cleaning Hub is still there and can be turned on or off for the team in Setup → Sections on or off.
- **Closing position checklists**: an area of their own for what each position does at close.
- **iPad link**: a page for admins with the kitchen tablet's link and a QR code to scan.
- **Subtasks**: a checklist task or position to-do can have smaller tasks tucked inside it. They show under the big task, open from the start, and can be closed with the arrow; only the big task counts.
- **Checklists by day**: a whole checklist (Monday Closing) or a single task can show only on certain days (Setup → Checklists). "Make a copy" builds a version for chosen days and can take over from the original on those days; pasting "Monday: Clean the hoods" sets a task's day; "What shows on each day" previews any day.
- **HOH Lead Scores**: each HOH Lead's average rating, change versus the previous period, weekly trend against the store average, star breakdown, handoff completion and every comment. Ratings export to CSV. Admins and directors always see scores; an admin can also open them to HOH Leads or everyone in Setup → Shift Handoff & ratings.
- **Kitchen notes**: notes on any equipment (or the kitchen in general), with an optional photo, pinned on Home until someone marks them fixed.
- **Checklists**: a few required **HOH Lead checklists** checked off in the app (daily or weekly), and **position checklists** where the paper checklist for each position is attached as a photo or PDF.
- **Waste log**: quick-pick items, reasons and units, with summaries and CSV export.
- **Setup** (admins only): store name, shift start times, waste reasons and units, HOH Leads, checklists, positions, equipment, team accounts and who sees lead scores. No code changes needed.
- **Open without signing in**: the team can open the app straight from a button in another app, with no sign-in screen. An admin copies the store's private **team link** in Setup → Open without signing in and uses it as that button's address. People who come in this way see what the store tablet sees and pick the HOH Lead at the top; leaders tap **More → Sign in** to get to their own scores and points. The admin can also open the app to anyone, or switch it off so everyone signs in.
- **Passkey sign-in**: people create an account with just their name and sign in with Face ID, a fingerprint or the device passcode. No email address needed.
- **HOH Lead Schedule**: directors and admins pick who leads each shift (type a new name if they aren't on the list; no account needed). The store tablet selects the scheduled lead by itself and ratings are credited to them.
- **Ratings by category**: the incoming shift gives separate stars for each category (Stocked, Clean, Prepped, Organized by default; edit them in Setup → Shift Handoff & ratings). The lead's score is the average.
- **Lead of the Month and streaks**: last month's top-rated lead (3 rated shifts minimum) shows on Home for everyone; streaks count shifts in a row at 4 stars or better.
- **Monthly Report** (directors and admins): one printable page with scores, handoffs, checklists, waste, equipment and training.
- **Lead points**: every shift earns points for its HOH Lead, and they add up: each daily HOH Lead checklist finished, the handoff submitted, each star of the setup rating, each cleaning job checked off, and the photo of the night's waste. Points rank the leads on Lead Scores, show on each lead's page, the Overview and the Monthly Report, and each item on Home shows what it's worth. Point values are set in Setup → Points.
- **Leaderboard**: everyone sees the top 5 HOH Leads by points this week or this month, on Home and on its own page. It never shows who's last or anyone's breakdown, and a lead who isn't on it sees only their own points (on their own phone, never the store tablet) and how many more would get them on the board.
- **Waste Log is not Shared Table**: a notice at the top of the Waste Log says so (wording editable in Setup → Waste Log).
- **One picture of all the night's waste**: the closing shift lays everything out and takes one picture (switch in Setup → Waste Log); it shows next to what was logged that shift so the count can be checked, and the PM card on Home asks for it. Each item logged on the closing shift also needs its own photo (separate switch in Setup → Waste Log).
- **Cleaning Hub**: cleaning jobs for the whole HOH, grouped by area. Each repeats every day, week, month or any number of days, belongs to the AM shift, the PM shift or either, and can require a photo. The hub shows what's left today, what's overdue, what's done (with who did it) and what's coming up; each shift's Home card has a Cleaning line. Admins edit jobs in Setup → Cleaning jobs.
- **Two-part cleaning night**: today's weekly cleaning, then the monthly cleaning that is set for that day (one a day, in the same order every month; closed days are skipped). A task can be moved in one month only, or in every month (Setup → Cleaning tasks). A missed one stays listed until it’s done or the month ends. The same two parts show on the closing lead's checklist.
- **Drag and drop**: hold the dots next to a task and drag it, on every list in Setup.
- **The closing lead's checklist** has its own page in Setup → Closing Lead checklist. It's the same every night; weekly, certain-day and monthly things go in Cleaning tasks.
- **Parts of the day**: Opening checklist, Lunch transition, Shift change, Dinner prep and Closing on the Checklists page, with each list's start time on the front (Setup → Checklists).
- **Closing expectations**: a page HOH Leads read and acknowledge from Home; directors and admins see who has (Setup → Closing expectations).
- **Start time on every checklist**: on the front of each HOH Lead list and position card (its own time, or the time of its part of the day).
- **Start time on every closing position to-do**: each says when to start it, earliest first; set on the to-do itself or by pasting “8:30 PM Clean the bun toaster”.
- **Closing pictures**: five pictures of the entire kitchen at the end of the night taken by the HOH Lead in the closing shift's Shift Handoff, before handing off, with a camera that stays open for all of them (how many, and what each shows, in Setup → Shift Handoff & ratings), kept by night.
- **Shared Table**: pictures of what goes to Shared Table each night, by day, apart from the Waste Log.
- **Photos per cleaning task**: each task can need 1 to 12 photos (Setup → Cleaning tasks); it's done when the last one is in.
- **Edit a checklist where it is** (admins): “Edit this checklist” on any checklist or position page changes its tasks right there.
- **Announcements**: directors and admins post something the team needs to know; it pops up when a HOH Lead picks their name or someone signs in, and they acknowledge it under their name.
- **Coaching Notes** (directors and admins): notes on each HOH Lead (coaching or praise), follow-up dates that show up under Needs attention, and an option to share a note with that lead. Shown on the lead's score page and in the Monthly Report.
- **Photo tasks**: any checklist task or position to-do can require a photo to check it off.
- **Printed checklists**: switch a checklist or position to “Done on paper” and print it from the app. The QR code on the printout opens only the tasks that need a picture, with no sign-in: type your name at the top, then take the pictures. Print the whole list, only the picture tasks, or just the QR code. Checklists → Checklist pictures shows every picture by day, who took it, and what’s missing.
- **Start-by times and how-to notes**: a checklist task can have a time to start by and a short note. Tasks with the same time are grouped under it, and the heading says when it's time to start. Nothing is called late: the app logs who checked it off and at what time. In Setup, tap **Time & note** on a task, or paste lines that start with a time ("7:00 PM Clean 1st Grill").
- **Boil Outs**: which Henny to boil out today and why, how many days each one has been going (it goes up by itself), what's coming up, and past boil outs. The AM shift taps when it's done, or picks another one and says why. Spicy Hennies go on set days, like every other Saturday. Fry Hennies have their own rotation, on Saturdays. Set up in Setup → Boil outs.
- **Change log** (admins, Setup → Change log): who changed what and when: lists, tasks, start times, cleaning, schedule, people and settings, who made a new account, with what a deleted list had on it.
- **Equipment & Supplies**: a message board, not an equipment tracker. Post "something's broken" or "we need something" (oven mitts, a scraper); it stays up until someone marks it fixed or got it.
- **Phone notifications**: when an admin turns them on (Setup → Phone notifications), each kind has its own switch: a reminder if a handoff isn't submitted 30 minutes after the shift ends, broken/needed posts (to directors and admins), and a lead's shift being rated. (There is no "schedule sent" or "shift reminder" notification; the owner had them removed.) A lead needs their own account linked to their name (Setup → HOH Leads) and to turn notifications on in Account; on an iPhone the app must first be added to the Home Screen.
- **Live updates** across devices, **phone and tablet layouts**, and a light or dark theme per device.

## How the app is organized

- **Shift ready first**: everyone's Home opens on what this shift has to do; around the shift change it shows AM and PM side by side (times in Setup → Store name & shift times, the other shift always one tap away) (rate the last shift's setup, that shift's checklists, handoff photos and notes), with the current shift highlighted and anything left from an earlier shift marked "Not finished". For HOH Leads, team members and the store tablet the phone tab bar is Home, Checklists, Handoff, Kitchen (equipment & supplies, waste) and More.
- **Managing** (directors and admins): a switch on Home opens the **Overview**: the lead score record, a "Needs attention" list (unscheduled shifts, broken equipment and supply requests, coaching follow-ups, handoffs not submitted, shifts not rated, low scores, accounts waiting for a role, when new ones have to) and today shift by shift. The phone tab bar is Home, Scores, Schedule, Kitchen and More. Each line under Needs attention can be cleared with its X (or Clear all); anything new still shows, and cleared lines can be put back.
- The menu is grouped (Performance, Team, Run the shift, Kitchen, Admin), in the order that fits the person's role.
- **Setup** tabs: Store, People, HOH Leads, Lead scores, Checklists, Cleaning, Positions, Waste Log.
- **Feels like the owner's other apps** (see `docs/house-style.md`): pull down to refresh, pop-ups slide up from the bottom with a handle, Undo after everyday changes, count badges on the tab bar, folded detail, a celebration when a list is cleared (switch it off in Account), and the version number in Account.

## Lead scores: how a rating is credited

1. When the shared kitchen device picks the **HOH Lead**, the app records that lead as running the shift. (A lead who submits the handoff from their own linked account is recorded too.)
2. The incoming shift rates the setup they walked into. The rating counts for the recorded HOH Lead. If no lead was recorded, the person rating picks one from the HOH Leads list.
3. Leads can't rate their own shift, and a rating can only be changed by the person who made it or by a lead, director or admin.
4. Directors and admins can move a rating to the correct lead or delete it from the lead's score page.

The record lives in the `shift_ratings` table, with two read-only views for browsing in the Supabase Table Editor: `lead_rating_history` (one row per rating) and `lead_scores` (one row per lead).

## Who gets credit for an entry

| Signed in as | Entries are credited to |
| --- | --- |
| **Shared Kitchen Device** account (the store tablet) | The **HOH Lead** picked from the HOH Leads list at the top of the screen. The device asks again whenever the shift changes or a new day starts. |
| Nobody (opened from the team link, no sign-in) | The **HOH Lead** picked at the top of the screen, exactly like the store tablet |
| A personal account (Team Member, HOH Lead, Director) | That person's own name |

The database fills in the name itself, so it can't be faked or edited afterward.

## Roles

| Role | Can do |
| --- | --- |
| No access | Nothing. New accounts start as Team Member; an admin can switch that to “No access until I give them a role” (Setup → Team accounts), or set anyone to it. |
| Team Member | Checklists, handoffs, rating the previous shift, kitchen notes, waste log |
| HOH Lead | All of the above, plus the focus of the week, shoutouts, and fixing other people's entries |
| Director | All of the above, plus the **lead score record** (always visible) and moving or deleting ratings |
| Shared Kitchen Device | Same as Team Member, but credits the selected HOH Lead |

**Admin** is a switch on top of any role (Setup → Team accounts). Admins configure the app: everything in **Setup**, team accounts (change roles, choose what new accounts can do, sign-in codes, delete accounts) and who can see lead scores. A Director without the Admin switch can't change the setup. There is always at least one admin, and the very first account becomes Director + Admin automatically.

**View the app as another role** (admins, Account → View the app as…): see exactly what the store tablet, a particular HOH Lead, a team member, a director without Setup, or someone with no access sees. A purple banner stays on top with Switch and Exit. Logging is switched off during the preview, so nothing is saved under the wrong name, and the store tablet's HOH Lead isn't changed.

**Turn sections off for the team** (admins, Setup → Sections on or off): while the team is learning the app, switch off any of Checklists, Cleaning Hub, Shift Handoff, Equipment & Supplies, Waste Log, Lead Schedule, Leaderboard & points, or Focus & shoutouts. A switched-off section disappears for HOH Leads, team members and the store tablet: from the menu, the phone tabs, Home and phone notifications. Directors and admins still see it, marked "Off", so they can set it up first. Nothing is deleted; switch it back on any time.

**Show or hide the test data** (admins, Setup → Test data): the app came with made-up entries under names ending in "(test)" (checked-off checklists, cleaning, handoffs, ratings, waste, broken/needed posts, coaching notes). One switch hides them from everyone, on every screen and in every count, so only real work shows; switch it back on and they return. Nothing is deleted, and everything logged from now on is real and always shows. Practice sign-in accounts are not affected.

**Open the app without signing in** (admins, Setup → Open without signing in): three choices. *People who use the team link* (the default): the link opens the app with no sign-in and the phone remembers it, while the app's plain address still asks for a sign-in so nobody sees the store without the link or an account. *Anyone who opens the app*: no link needed. *Nobody*: everyone signs in, as before. "Make a new link" replaces the link, and every phone that used the old one goes back to the sign-in screen at once. Without signing in, people get the store tablet's view and nothing more: no Setup, no Coaching Notes, no Monthly Report, and lead scores only if scores are open to everyone. Signing in is still there for leaders (More → Sign in), and it works the way it always did.

**Setup is a list of pages**, grouped by what you're doing, each with a line saying what it changes: *Your store* (Store name & shift times, Phone notifications, Change log), *What the team sees* (Sections on or off, Test data), *People* (Open without signing in, Team accounts, HOH Leads), *Daily work* (Checklists, Position checklists, Cleaning tasks, Boil outs, Waste Log) and *Scores & points* (Shift ratings, Points).

## First-time setup (do this once)

1. **Passkeys are switched on** in Supabase (Authentication → Passkeys), with `hoh-operations-hub.vercel.app` as the passkey address.
2. **Create your account first** (just your name, then save a passkey). The very first account becomes **Director + Admin** automatically.
3. **Add your HOH Leads** in **Setup → HOH Leads**.
4. **Create the store tablet's login.** On the tablet, create an account named something like "Store Kitchen" and save a passkey, then set its role to **Shared Kitchen Device** in **Setup → Team accounts**.
5. **Everyone else** makes an account and comes right in as a Team Member (**Setup → Change log** says who joined). Change their role in **Setup → Team accounts**, and switch on **Admin** for anyone else who should configure the app.
6. Edit the starter checklists, equipment and waste items in **Setup** to match your kitchen.

For a lost or new phone, an admin makes a one-time **sign-in code** in Setup → Team accounts; the person enters it on the new device and saves a new passkey there. Signing in with an email and password still works for accounts that have one.

## Running locally

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # production build in dist/
```

The Supabase URL and publishable key are built in (they're meant to be public; row-level security protects the data). To point at a different project, copy `.env.example` to `.env` and change the values.

## Hosting

The live app: **https://hoh-operations-hub.vercel.app** (Vercel project `hoh-operations-hub`, built from this repository).


`npm run build` produces a static site in `dist/` that works on any static host (Vercel, Netlify, Cloudflare Pages, GitHub Pages). It uses hash routing (`/#/waste`), so no server rewrites are needed.

## Database

The schema lives in `supabase/migrations/` and has already been applied to the `hoh-operations-hub` Supabase project:

- `0001_initial_schema.sql`: tables, roles, attribution triggers, row-level security
- `0002_starter_data.sql`: starter checklists, equipment and waste items
- `0003_lock_down_functions.sql`: removes public access to internal functions
- `0004_realtime_setup_tables.sql`: live updates for the setup lists
- `0005_shifts_handoffs_notes.sql`: store settings, AM/PM shifts, focus of the week, shoutouts, shift handoffs with photos, position checklists, file storage
- `0006_lead_scores.sql`: shift ratings credited to HOH Leads, score visibility, linked lead accounts, score views
- `0007_only_directors_move_rated_shifts.sql`: only directors can move a rated shift to a different lead
- `0008_drop_old_rating_columns.sql`: removes two unused rating columns from `shift_handoffs` (run once in the Supabase SQL Editor)
- `0009_signin_codes.sql`: one-time sign-in codes for setting up a passkey on a new device
- `0010_admins.sql`: the Admin switch; only admins change Setup, team accounts and who sees lead scores
- `0011_schedule_categories_fryers_training_push.sql`: HOH Lead schedule, ratings by category, Lead of the Month, photo tasks, Who's Trained, notification subscriptions
- `0012_shift_reminder_job.sql`: the every-10-minutes job that calls `notify` (today only for the handoff reminder; notification keys live in `private.push_config`, never in this repository)
- `0013_supplies_coaching_more_notifications.sql`: Equipment & Supplies board, Coaching Notes, more notification types and their switches
- `0014_cleaning_hub.sql`: Cleaning Hub jobs and check-offs, with starter jobs
- `0015_points_and_waste_photos.sql`: lead points per shift, point values, and photos on waste entries (required at close)
- `0023_waste_count_photo_and_note.sql`: the "not Shared Table" notice and one picture of all the night's waste 
- `0031_cleaning_by_day_or_area.sql`: cleaning given out by day or by area, the cleaning page's own name
- `0030_tasks_open_a_page.sql`: a checklist task can have a button to another page
- `0056_one_closing_lead_a_night.sql`: the whole night’s cleaning belongs to the one person who closed
- `0029_cleaning_crew.sql`: the cleaning crew, who had which job each night, and the picture rule
- `0036_closing_lead_page.sql`, `0037_subtasks.sql`, `0038_position_parts_and_subtasks.sql`: the Closing Lead page's settings, subtasks (never counted), and parts of the day on position to-dos
- `0028_cleaning_on_checklists_and_waste_back_end.sql`: cleaning jobs on checklists and certain days, the closing lead's Cleaning Hub, and the back-end question in the Waste Log
- `0039_closing_leads.sql`, `0040_closing_positions.sql`, `0041_position_lists_from_paper.sql`: closing leads who aren't HOH Leads, closing position checklists, and the store's paper lists
- `0042_leads_apart_prep_time.sql`: a prep time for each part of the day, the handoff off the closing lead's page, and the owner's corrections to the paper lists
- `0043_monthly_cleaning_on_set_days.sql`: every monthly cleaning task has its own day of the month, one a day
- `0044_night_pictures_and_position_start.sql`: Shared Table pictures, closing pictures, several photos for a cleaning task, a start time for positions, and the “Made by” tag
- `0045_position_task_start_times.sql`: a start time for each to-do on a closing position checklist
- `0046_closing_pictures_count_on_the_handoff.sql`: a rated shift's picture count includes the closing pictures
- `0050_what_each_rating_means.sql`: a description under each thing that gets rated
- `0051_change_log.sql`: a record of every change to lists, people and settings
- `0052_boil_outs.sql`: the Hennies and the boil out rotation
- `0053_fry_hennies.sql`: fry Hennies with their own Saturday rotation
- `0049_monthly_day_for_one_month.sql`: a monthly cleaning task can be on another day in one month only
- `0048_todays_weekly_cleaning.sql`: “Today's weekly cleaning” in the store's own lists
- `0047_clear_attention_and_home_shift_times.sql`: what each person cleared from Needs attention, and when Home changes from one shift to the next
- `0027_position_todo_lists.sql`: a typed to-do list on each position checklist, checked off per shift
- `0026_checklist_days.sql`: checklists and tasks that show only on certain days of the week, and points that respect them
- `0025_clearer_ratings.sql`: closed days, and whether the rating card names the lead
- `0024_waste_item_photo_at_close.sql`: a photo with every closing-shift item is required again, with its own switch
- `0016_leaderboard.sql`: top-5 leaderboard (never last place) and your own points
- `0017_checklist_times_and_store_lists.sql`: do-by times and how-to notes on checklist tasks, the store's own checklists (starter lists hidden)
- `0018_checklist_order.sql`: the store's checklists listed first
- `0019_general_closing_rest_and_pre_peak_night.sql`: the rest of General Closing and the Pre-Peak Night checklist
- `0020_hidden_sections.sql`: sections an admin turned off for the team (Setup → Sections on or off)
- `0021_sample_data_switch.sql`: marks the made-up "(test)" entries and lets an admin hide them from everyone (Setup → Test data); nothing is deleted
- `0022_open_without_signing_in.sql`: the built-in no-sign-in account, the team link (kept in the `private` schema, never in this repository) and the rule that only sessions let in through it count (Setup → Open without signing in)

Edge functions:

- `supabase/functions/account`: creates passkey accounts, redeems and makes sign-in codes, lets admins see how people sign in, remove lost passkeys and delete accounts (Setup → Team accounts), and lets people in without signing in when the team link or the store's setting allows it (Setup → Open without signing in)
- `supabase/functions/notify`: sends phone notifications (handoff reminder, broken/needed posts, shift rated, test)
- `supabase/functions/set-password`: lets admins set a temporary password for someone who signs in with email (Setup → Team accounts)
