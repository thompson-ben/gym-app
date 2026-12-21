# setmodo.

> Formerly **Splitmate**. User-facing text now says Setmodo; internal identifiers (on-device storage keys such as `splitmate:v1:…`, the local Supabase `project_id`, fixture accounts) keep the old name on purpose so existing devices and data are unaffected.

**Workout Planner & Tracker.** A phone-first web app for planning training splits and logging workouts, with your previous sets beside today's inputs.

- Create named training splits, each with workouts, and exercises with targets.
- Activate one split at a time and keep a history of when each split was active.
- Log sets quickly, seeing what you did last time. A set only counts once you confirm it.
- Exercise history belongs to **you and the exercise**, not to a split or workout. Change splits freely; history follows the exercise.
- Share a split with a friend as a snapshot. They copy it and see their own history, never yours.

Built with Next.js 16 (App Router), TypeScript, Tailwind CSS 4 and Supabase (Auth and Postgres). It is designed to be deployed on Vercel.

---

## Quick start (local)

Requirements: Node 20.9+, Docker (for the local Supabase stack).

```bash
npm install
npm run db:start          # starts local Supabase, applies migrations, loads the demo seed
cp .env.example .env.local
npx supabase status       # copy API URL and Publishable key into .env.local
npm run dev               # http://localhost:3000
```

Local demo account (created only by `supabase/seed.sql`, **local only**):

| Email | Password |
|---|---|
| `demo@splitmate.test` | `splitmate-demo` |

It contains one real reference workout (Chest & back, 21 September 2026) and two splits. Nothing else is invented, and new accounts start empty. The equipment used for the incline press is not confirmed, so it is logged on a custom exercise labelled **"Incline press · equipment unconfirmed"** rather than a catalogue variation. Once the variation is confirmed, edit the exercise (name, variant, equipment); its history is kept.

Emails sent by the local stack (sign-up confirmation, password reset) are caught by Mailpit at <http://127.0.0.1:54324>. Email confirmation is **on** locally, as in production.

### Scripts

| Command | What it does |
|---|---|
| `npm run dev` / `build` / `start` | Next.js |
| `npm run lint` / `typecheck` | ESLint / TypeScript |
| `npm run test:unit` | Pure logic: previous-set matching, session edits, sync engine, storage isolation, timer, formatting |
| `npm run test:db` | Migrations, functions and RLS against the local database (needs `db:start`) |
| `npm run test:e2e` | Playwright against a production build and local Supabase (run `npm run build` first; reads the local stack's keys from `supabase status`). Default project is Chromium; `--project=iphone-webkit` runs Safari's engine with an iPhone profile where WebKit is installed (e.g. inside `mcr.microsoft.com/playwright`) |
| `npm run db:reset` | Re-apply all migrations and the local seed |
| `npm run icons` | Regenerate PWA icons |
| `node scripts/dev-fixtures.mjs` | **Local only.** Creates three fixture accounts (`new@`, `one@`, `active@fixtures.splitmate.test`, password `splitmate-fixture`): no data, one session, and a realistic active user with an old split, long names, high-rep sets, a custom variant and a quick workout. Refuses to run against anything but localhost |

---

## Deployment (Supabase + Vercel)

Use a **dedicated** Supabase project for Setmodo: the migrations create tables and functions in `public`, so never point it at another product's project. The app needs **no service-role key**; all data access runs as the signed-in user under Row Level Security.

### 1. Supabase project

1. Create a project named e.g. `splitmate` (dashboard → New project). Note its **project ref** (the `<ref>` in `https://<ref>.supabase.co`).
2. From this repository:
   ```bash
   npx supabase login                       # opens a browser; no token goes in the repo
   npx supabase link --project-ref <ref>    # confirm the prompt names the app's own project (created as "splitmate")
   npx supabase db push                     # applies supabase/migrations/* (schema, functions, catalogue, past workouts, profile backfill, backdated activation, quick workouts)
   ```
   `db push` never runs `supabase/seed.sql`, so no demo data reaches the hosted project.
3. **Authentication → Sign In / Providers → Email**: email + password on, **Confirm email on**, minimum password length **8**.
4. **Authentication → URL Configuration**
   - Site URL: `https://<production-domain>`
   - Redirect URLs (add each line):
     ```
     https://<production-domain>/auth/confirm
     https://<production-domain>/auth/reset
     https://*-<vercel-team-slug>.vercel.app/auth/confirm
     https://*-<vercel-team-slug>.vercel.app/auth/reset
     ```
     The last two let Vercel preview deployments use sign-up and password reset. Links whose redirect is not on this list fall back to the Site URL and will not complete.
5. **Authentication → Emails → Templates**: paste the two templates from this repository so links work on any device (the default templates use PKCE links that only work in the browser that asked for them; the app accepts both):
   - *Confirm signup*: subject `Confirm your Setmodo account`, body `supabase/templates/confirmation.html`
   - *Reset password*: subject `Reset your Setmodo password`, body `supabase/templates/recovery.html`
6. **Authentication → Emails → SMTP**: configure a real SMTP provider before inviting users. Supabase's built-in sender is heavily rate-limited and meant for testing.
7. **Project Settings → API Keys**: copy the Project URL and the **Publishable** key (`sb_publishable_…`; the legacy anon key also works).

### 2. Vercel project

1. Vercel → Add New → Project → import `thompson-ben/gym-app`. Framework preset Next.js; build and output settings unchanged.
2. Environment variables (Production **and** Preview):

   | Name | Value |
   |---|---|
   | `NEXT_PUBLIC_SUPABASE_URL` | `https://<ref>.supabase.co` |
   | `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | the publishable key |

   Both are public by design (they are sent to the browser); no secret is needed.
3. Deploy. Put the production domain into Supabase's Site URL and redirect URLs (step 1.4).

> Status: no deployment has been made or verified from this repository. The build session had no Supabase or Vercel credentials. All verification so far is against the local Supabase stack.

---

## Accounts and password reset

- Sign-up requires confirming the email address. The confirmation link lands on `/auth/confirm` and continues to where the person started (for example a shared split).
- **Forgot password?** on the sign-in screen opens `/forgot-password`. The response is always the same ("If an account exists for …, we have sent a link"), whether or not the address has an account; only rate limiting is reported.
- The reset email links to `/auth/reset`, which verifies the one-time token and opens `/reset-password` to choose a new password. Used, forged or expired links (including Supabase's own `otp_expired` redirect) return to `/forgot-password` with "That reset link is invalid or has expired". Opening `/reset-password` without a recovery session asks for a new link.
- Required redirect URLs: `/auth/confirm` and `/auth/reset` on every origin the app is served from (see Deployment step 1.4).

### Sign in with Apple / Google

The sign-in screen shows **Continue with Apple** and **Continue with Google** above the email form, once each provider is listed in the Vercel environment variable `AUTH_PROVIDERS` (`apple`, `google` or `apple,google`). Leave it unset until the provider is switched on in Supabase, or the button would lead to an error.

- Both return to `/auth/confirm` (the same redirect URL as email confirmation), which continues to where the person started. Cancelling on Apple's or Google's screen comes back to sign-in with a message.
- New accounts get the same trial or free access as email sign-ups, keep their ad / referral attribution, and start with the name the provider shares. Signing in with Apple or Google using the same verified email as an existing account opens that account.
- **In the iOS app** Apple uses its native sheet (`src/lib/native-apple.ts`): Apple's identity token is exchanged with `signInWithIdToken` (nonce hashed for Apple, raw for Supabase), so nothing redirects. It needs the app's bundle ID in the Apple provider's Client IDs and the **Sign in with Apple** capability on the Xcode target. Google isn't offered in the app.
- **Google refuses to sign in inside the Facebook / Instagram app's browser** (`disallowed_useragent`). There, the Google button is replaced by a note on opening the page in Safari or Chrome; Apple and email still work.

**Apple** (needs an Apple Developer account):
1. Certificates, Identifiers & Profiles → **Identifiers** → + → **App ID** (e.g. `com.notchlift.app`), with **Sign in with Apple** ticked.
2. **Identifiers** → + → **Services ID** (e.g. `com.notchlift.web`; this is the *client ID*). Tick **Sign in with Apple** → Configure: primary App ID from step 1; Domains `<project-ref>.supabase.co`; Return URL `https://<project-ref>.supabase.co/auth/v1/callback`.
3. **Keys** → + → tick **Sign in with Apple** (configure with the App ID) → download the `.p8` file (only once; keep it safe, never commit or share it). Note the Key ID and your Team ID (top right).
4. Make the client secret from the Team ID, Key ID, Services ID and `.p8` with the generator in Supabase's "Login with Apple" guide. **It expires after 6 months**: set a reminder to make a new one and paste it in.
5. Supabase → Authentication → Sign In / Providers → **Apple**: enable; Client IDs = the Services ID **and** the iOS bundle ID, comma-separated (`com.notchlift.web,com.notchlift.app`); Secret Key = the generated secret.
6. Private relay ("Hide My Email"): Apple Developer → Services → **Sign in with Apple for Email Communication** → add `setmodo.com` and the address emails are sent from, so trial and reminder emails reach people who hid their address.
7. Account deletion in the iOS app also revokes Sign in with Apple (App Store guideline 5.1.1(v)): the delete sheet shows Apple's sheet for a fresh authorization code, and `/api/account/apple-revoke` exchanges and revokes it (`src/lib/apple-revoke.ts`). Vercel needs `APPLE_TEAM_ID`, `APPLE_KEY_ID` and `APPLE_PRIVATE_KEY` (the whole `.p8` text from step 3, the same key Supabase uses). Without them the account is still deleted, but not revoked.

**Google**:
1. Google Cloud Console → new project → **Google Auth Platform**: Branding (app name Setmodo, support email, home page, privacy and terms links, authorised domains `setmodo.com` and `<project-ref>.supabase.co`), Audience **External**, then **Publish**. Only the basic scopes (email, profile) are used.
2. **Clients** → Create client → **Web application**: authorised JavaScript origin `https://www.setmodo.com`; authorised redirect URI `https://<project-ref>.supabase.co/auth/v1/callback`.
3. Supabase → Authentication → Sign In / Providers → **Google**: enable; paste the client ID and client secret.

Then add `AUTH_PROVIDERS` in Vercel (Production) and redeploy.

The sign-up form also records anonymous steps for the dashboard (migration 23): tapped Create account, tapped Apple / Google, and why a sign-up didn't go through (a reason code, never what was typed), plus whether the page was inside the Facebook / Instagram app. Admin → Sign-up funnel → **On the sign-up form** shows them with new accounts by method.

---

## How it works

### Data model

```
user ─┬─ splits ── workout_templates ── template_exercises ──> exercises
      ├─ split_active_periods (one open at most, no overlaps)
      ├─ workout_sessions ── session_exercises ──> exercises
      │                        └─ session_sets (confirmed = performed)
      └─ split_shares (token + frozen snapshot)
```

- **History is keyed by `(user_id, exercise_id)`.** "Previous performance" is the most recent *completed* session containing the exercise, across all splits and workouts. It is never mixed across days and never taken from unfinished sessions (`previous_performance()`).
- **Sessions are snapshots.** Starting a workout copies names and targets into the session. Editing, renaming or deleting a template (or split) never changes completed sessions. Source references become `NULL` instead of cascading.
- **Ownership is structural.** Child rows reference parents through composite `(id, user_id)` foreign keys, so a user cannot attach rows to someone else's split, template or session even by submitting their ids. Exercises used in templates and sessions must be catalogue exercises or the user's own (trigger `assert_exercise_usable`).
- **Activation** (`activate_split`) is transactional and serialised per user. It closes the open period and opens a new one; re-activating the current split is a no-op. A partial unique index enforces a single open period, and a `btree_gist` exclusion constraint forbids overlapping periods, including via date corrections.
- **Catalogue**: 89 curated exercises with ids derived from their slug (`md5('splitmate.catalogue:'||slug)`). They are stable across environments and re-running the migration is safe. Genuinely different variations (barbell, dumbbell, machine…) are separate exercises.
- **Tracking modes**: `weight_reps`, `bodyweight_reps` (reps only) and `added_weight_reps` (e.g. weighted dips; shown as `+10 × 10`, and `0` means bodyweight).

### Custom exercises and sharing

- Custom exercises are private rows owned by their creator. Users can add a **variant** (e.g. "Gym A · Hammer Strength"). Every custom exercise, variant or not, is its own row with its own id, and history is looked up by id only, never by name. Two "Chest press" machines with different variants, and the catalogue's Machine Chest Press, therefore keep three separate histories (covered by a database test, including after sharing and copying). Creating a custom exercise with a similar name only *suggests* the existing ones; nothing is merged automatically.
- A share link exposes a **snapshot**: split name, shared description, workouts, exercises and targets, and template notes only if the owner opts in. It never includes weights, reps, history, session notes, activation dates or profile details. The owner sees an exact preview before creating the link, can **update the snapshot** explicitly, and can **revoke** it. Revoking does not affect copies already made.
- Catalogue exercises keep their canonical ids in the snapshot, so a recipient's own history appears immediately.
- Custom exercises are shared as **definitions** (name, variant, muscle, equipment, tracking mode) plus an opaque reference. When copying, each one becomes a **new custom exercise owned by the recipient**, with empty history, unless the recipient **explicitly picks** one of their existing exercises instead. Similar names are only suggested, never auto-matched. Copies record the reference so a later copy of the same exercise can be suggested.
- `get_shared_split(token)` and `copy_shared_split(token, choices)` are the only `SECURITY DEFINER` entry points. The token is 192 bits of randomness, and having it grants nothing beyond that snapshot.

### Logging, autosave and poor connectivity

- Every edit is written immediately to `localStorage`, namespaced by the authenticated user id, then synced to the server after an 800 ms debounce through `sync_session()`.
- **Idempotent writes**: each write carries a write id. If the outcome is unknown (offline, timeout, 5xx), the *identical* write is re-sent before anything newer, and the pending write is persisted with the record, so retries after a reload or reconnect apply exactly once.
- **Conflicts** (another tab or device changed the same workout) use optimistic concurrency on a server revision. A stale write is rejected and the logger asks which version to keep; nothing is overwritten silently. Tabs in the same browser follow each other's edits via `storage` events.
- **Discarded sessions cannot be resurrected** by late writes; finishing is idempotent; there can be only one in-progress session per user.
- The status badge says **Saved** only after the server confirms. Otherwise it shows Saving, Offline · on this device, Needs review, or Sync failed · Retry.
- Only confirmed sets count. Prefilled weights and placeholder reps are drafts; finishing removes all unconfirmed rows, and a workout with no confirmed sets can only be continued or discarded.
- **Offline scope**: an already-open workout keeps working without a connection and can be reloaded offline. Other screens (splits, history, finishing, discarding) need a connection.

### Where workout data lives on the device

| Store | What is in it | Scope |
|---|---|---|
| `localStorage` key `splitmate:v1:<user-id>:session:<session-id>` | The in-progress workout: exercises, sets (confirmed and draft), the pending write and its write id, server revision, conflict copy, last-session sets for the Previous column, cached next-session targets and which ones you hid (suggestions only, never synced), rest-timer start, logger settings | Per browser profile and origin; namespaced by the signed-in user's id; every read checks that the stored user id matches |
| `localStorage` key `splitmate:v1:last-user` | Only the id of the last signed-in account (lets the offline shell find that account's workout) | Per browser profile |
| Cache Storage `splitmate-shell-<build id>` (service worker; replaced on each deployment) | The static `/offline` page and content-hashed JS/CSS, icons and manifest. **No user data**: no authenticated page, RSC payload or API response is ever cached | Per origin |
| Cookies `sb-<ref>-auth-token*` (set by Supabase) | The auth session | Per origin |
| Cookie `sm_tz` | Browser time zone, so the server formats dates correctly | Per origin |

So "not cached by the service worker" does **not** mean "not stored locally": the workout itself is deliberately stored in `localStorage` so a set is never lost to a dropped connection; the service worker only stores the code needed to open it.

**Account isolation and unsynced edits**

- A record is only ever loaded for the account whose id is in its key *and* body, and the sync code sends it only while that same account is signed in (it checks the Supabase session's user id before every write). If the session expired or another account is signed in, nothing is sent: the badge shows **Sign in to sync** and the edits are kept.
- Finishing or discarding a workout is refused unless the owning account is signed in, so another account can never cause a local workout to be dropped.
- **Sign out** (Profile) checks for unsynced edits first and warns; confirming signs out and deletes that account's local workout data from the device. With nothing unsynced it clears silently.
- **Switching accounts** without signing out (e.g. a session expired and someone else signs in): on sign-in, other accounts' records that are fully synced are deleted; records with unsynced edits are kept, still invisible to the new account, so their owner can sync them after signing back in.

### Logging past workouts

**Train → Log past workout** (top right, also on each workout preview): choose the workout, pick the date and time it was performed, then log as usual. The logger shows "Logging a past workout" and, on finishing, the workout is saved for that date (not the day it was typed in). You can also move a workout later: **Change workout date** in the logger menu, or **Edit → Change date** on a finished workout (moving keeps its duration). Future dates are rejected.

History, the Previous column and charts are ordered by the performed date, so past workouts can be entered in any order; while logging a past workout the Previous column compares with the workout *before* its date. The active-period "workouts completed" count includes a past workout only if its date falls inside the period; set the split's start date (split page → **Change start date**, or **Activate from an earlier date**; Train → tap the active split summary) if you activated the split after you started training on it.

### Quick workouts

**Train → Quick workout** starts a one-off session with no template: give it an optional name, then tick the exercises you're doing (the picker allows several at once, added in the order ticked). It isn't part of any split, so it doesn't count towards a split's active period, but every set counts towards each exercise's history and Previous column. "Log a past quick workout" works like Log past workout. Any workout can be renamed from the logger menu (the template is not affected).

### Train: what comes next

Train leads with one decision. If a workout is in progress, **Resume** replaces everything else (a second session cannot be started). Otherwise it shows a compact summary of the active split (one tap to its page, where dates are managed), the **suggested next** workout, the other workouts as compact rows (tap for a preview, or Start), Quick workout, and the last three workouts. "Log past workout" sits in the header.

The suggestion is a rotation hint, never a readiness judgement (`src/lib/next-workout.ts`, unit-tested): **the active split's workout done longest ago.**

- Only the active split's current workouts are candidates; empty workouts are passed over.
- "Done" means a completed session of that workout, dated when it was performed, so a past workout logged today counts on its own date. Quick workouts and other splits' workouts never count.
- A workout never done comes first (in split order). Otherwise the one with the oldest last-performed date; ties go to the earlier one in the split's order.

Tapping a workout opens a **preview** (`/train/workout/[id]`): exercise order, sets and rep ranges, last performance, notes and any target. Starting never requires the preview.

### Next-session targets (optional)

Off by default. Switch on per exercise in a workout (**Edit workout → exercise → Next-session targets**) and choose the weight you add when moving up (no default increment). Rules (`src/lib/progression.ts`, unit-tested):

| Rule | Detail |
|---|---|
| Eligible | Weight × reps exercises with a rep range (min and max) and a working-set count. Bodyweight and added-weight exercises are never progressed automatically: bodyweight is not recorded |
| Comparable basis | Same exercise identity (each gym variant is its own exercise) and the **same prescription** as now: identical rep range and set count in that session's snapshot. The same workout entry is preferred; otherwise the latest comparable performance from another workout is used and named ("Based on Upper B, 3 Oct") |
| Sets used | The first *N* completed working sets (*N* = working-set count). Warm-ups, unconfirmed and skipped sets never count; extra sets are ignored |
| No target | Fewer than *N* working sets completed, working sets at different weights, no comparable session, or settings incomplete. A short note says why |
| Increase | Every working set reached the top of the range → weight + your increment, aim for the bottom of the range ("You reached the top of your rep range on all working sets.") |
| Repeat | Otherwise → same weight, one more rep per set up to the top of the range. The weight is never lowered automatically |

Without targets switched on, an exercise whose last session reached the top of the rep range on every planned working set shows a factual nudge, **"Ready to go heavier"** (loaded exercises only; it names no weight because the increment is unknown), with a link to switch targets on. Targets can also be switched on or off mid-workout from the exercise's ⋯ menu → **Next-session targets**; this saves to the workout so it applies next time too.

When every target set is met or beaten (each completed working set at the target weight or heavier, with at least the target reps), the card shows **"Target hit!"** with a short pop and burst (skipped with reduced motion; no sound or vibration). Without a target, completing every planned working set at the top of the range shows **"Top of your range!"**. Both are derived from the logged sets, so undoing a set removes them, and reloading a finished exercise shows the banner without replaying the animation.

In the logger a target sits in a dashed **Target** box, apart from the Previous column. "Use 102.5 kg for remaining sets" only changes unconfirmed working-set weights; reps stay empty and nothing counts until each set is confirmed. **Hide** dismisses it for that session (stored on the device only). Targets are computed when needed and never stored as sets or in the session, so they cannot become, or be mistaken for, results.

### Workout summary and records

After finishing (and whenever a workout is opened later) the summary shows exercises and working sets, duration only for workouts logged live and between 5 minutes and 6 hours, a factual change per exercise against its previous session ("2 more reps at 30 kg"; only sets both sessions have are compared, so extra sets are never "better"), records, and next targets where this workout is their basis. Records (`src/lib/records.ts`) are recomputed from current history every time, so editing, re-dating or deleting a workout updates them:

- **First recorded performance**: no earlier working set of the exercise. Shown as "Your baseline is set"; no other record is claimed.
- **Heaviest load**: more weight (or added weight) than any earlier working set.
- **Rep record at a load**: more reps at a weight lifted before.
- **Estimated 1RM record**: Epley estimate from sets of 1–12 reps beats every earlier eligible set; always labelled as an estimate.
- Ties are never records. Warm-ups never count.

### Progress, history and split review

- **Exercise progress**: identity → latest session and its change → chart with the Est. 1RM / Volume / Heaviest tabs (shown from the first session; without a choice it opens on the first metric that has data, e.g. Volume when every set is above 12 reps) → full history → "How these numbers are calculated" on demand. **Best set** is the completed working set with the highest estimated 1RM *among sets of 12 reps or fewer* (high-rep sets only win when nothing else exists, by load). Chart points can be inspected by touch, mouse or arrow keys, and the same data is available as a table. Metrics: **Est. 1RM** (Epley `weight × (1 + reps ÷ 30)`, sets of 1–12 reps), **Volume** (weight × reps over working sets), **Heaviest**; reps-only and added-weight exercises show heaviest/most reps and total reps only.
- **Workout history** (`/history`): every completed workout by month performed.
- **Split review** (`/splits/[id]/review/[period]`, linked from each active period and from Progress): sessions performed during the period (half-open: start ≤ performed < end), working sets per Monday–Sunday week in your time zone, a breakdown by workout, and first-vs-latest best set for exercises done at least twice. It describes what was logged only: no adherence scores, no causal claims, and names appear as they were logged, so later template edits do not rewrite it.

### Rest timer

Remaining time is derived from the start timestamp (`Date.now()`), not from counting ticks, so it stays correct after the phone locks or the app is backgrounded. It uses the exercise's rest target or your default. Auto-start after confirming a set is optional, and it needs no notification permission (it vibrates briefly where supported).

---

## Verification

| Scenario | Covered by |
|---|---|
| A. History across splits | `tests/db` (SQL), `tests/e2e` (UI: Split B shows `72.5 × 9` from Split A) |
| B. Shared split with personal history | `tests/db`, `tests/e2e` |
| C. Template edits preserve history | `tests/db` (rename, remove exercise, delete template and split) |
| D. Active split periods | `tests/db` (A → B → A, repeats, overlaps, corrections, archiving) |
| E. Recovery and synchronisation | `tests/unit/sync.test.ts` (lost responses, reload, reconnect), `tests/e2e` (real offline reload, exactly-once check in the database) |
| F. Unperformed values | `tests/unit/doc.test.ts`, `tests/db`, `tests/e2e` |
| G. Custom exercises | `tests/db` (no merging, explicit mapping only, no access to another user's exercise) |
| H. Access controls | `tests/db` (unauthenticated and unrelated users, id hijacking, function access) |
| I. Timer | `tests/unit/timer.test.ts`, `tests/e2e` (clock jumped without ticks) |
| Variants kept apart | `tests/db` (two variants + catalogue machine, previous, history, share/copy) |
| Sign-up confirmation, password reset | `tests/e2e/auth.spec.ts` (real emails through local Mailpit: neutral response, reset, reused/forged/expired links) |
| Account switching and sign-out | `tests/unit/store.test.ts`, `tests/unit/sync.test.ts`, `tests/e2e/auth.spec.ts` |
| Installable PWA | `tests/e2e/auth.spec.ts` (Chrome installability check, manifest) |
| Next-workout order, overrides, retrospective entries | `tests/unit/next-workout.test.ts`, `tests/e2e/daily-training.spec.ts` |
| Target eligibility and suppression | `tests/unit/progression.test.ts`, `tests/db` (opt-in, snapshot prescription, skipped entries, privacy) |
| Targets never become sets | `tests/unit/doc.test.ts` (`applyTargetWeight`), `tests/e2e/daily-training.spec.ts` (database holds only confirmed sets) |
| Records after edits, ties, warm-ups, high-rep sets | `tests/unit/records.test.ts`, `tests/unit/progress.test.ts` |
| Split-period boundaries, weekly sets | `tests/unit/split-review.test.ts` |
| Cross-account privacy of new pages | `tests/e2e/auth.spec.ts` (preview, split review, history) |

### Memberships, founders and your data

Every account has a membership row (`public.memberships`): `founder`, `trial`, `paid` or `lapsed`. Users can read their own (Profile shows "Founding member") but cannot change it; only the owner can, from the Supabase SQL Editor. Payments are not built yet, so nothing is gated on it today.

| Task | SQL |
|---|---|
| Tag someone as a founder | `update public.memberships set status = 'founder', trial_ends_at = null where user_id = (select id from auth.users where email = 'friend@example.com');` |
| See everyone's status | `select u.email, m.status, m.trial_ends_at from public.memberships m join auth.users u on u.id = m.user_id order by m.created_at;` |
| Close the founding phase (new sign-ups start a 14-day trial instead) | `update public.app_settings set auto_founder = false;` |

While `auto_founder` is on (the default), **every new sign-up is a founder automatically**, and the migration made all existing accounts founders.

- **Export:** Profile → Your data → *Export as spreadsheet* (`/api/export?format=csv`: one row per completed set, local date and time, UTF-8 with BOM, formula-safe) or *Export everything* (`?format=json`: profile, membership, custom exercises, splits with workouts and periods, all workouts). Both run as the user under RLS.
- **Delete account:** Profile → Your data → Delete account (type DELETE). `delete_my_account()` removes the user's workouts, shares, splits, custom exercises, membership, profile and auth user, then the app clears local data. Friends' copies of shared splits are independent and stay.
- **Privacy and terms:** `/privacy` and `/terms` are public and linked from sign-up and Profile. They are a plain-English starting point; have them reviewed before charging. The contact address is hello@setmodo.com (`src/lib/company.ts`; `NEXT_PUBLIC_CONTACT_EMAIL` can override it). It appears in the footer, terms, privacy and every app email, which also set it as the reply-to address.

### First run, feedback and installing

- **First run:** an account with no splits sees a welcome on Train with three steps and *Start from a template* (Full Body, Upper / Lower, Push / Pull / Legs; `src/lib/starters.ts`). The chosen split is created and activated in one transaction (`create_split_from_plan`), built only from catalogue exercises, and is fully editable afterwards.
- **Feedback:** Profile → App → *Send feedback* (problem, idea, other). Stored in `public.feedback` with the last screen visited, app build and device; users can submit but not read it. Read it in the SQL Editor:
  `select f.created_at, u.email, f.kind, f.message, f.page from public.feedback f join auth.users u on u.id = f.user_id order by f.created_at desc;`
- **Add to Home Screen:** phone users in a browser see a dismissible card on Train. On Android/Chrome it opens the browser's own install prompt when available; on iPhone it shows the Share → Add to Home Screen steps (iOS has no install prompt). Always available again from Profile → App. Hidden once opened from the Home Screen icon.

### One-time tips

Train, the workout logger, Splits and Progress each show a short **Tip** card the first time they are opened on a device, explaining that screen's key points. "Got it" hides it for good (stored in the browser, not the account); Profile → App → **Show tips again** brings them all back.

### Upgrading an existing deployment

Migrations are additive and versioned; never reset a deployed database.

1. **Apply `supabase/migrations/20261002000008_progression_targets.sql` first** (`npx supabase db push`, or paste it into the SQL Editor). It adds `template_exercises.progression_enabled` (default `false`) and `progression_increment_kg` (nullable), re-creates `duplicate_split`/`duplicate_template` so copies keep those settings, and adds the read-only `progression_candidates` function. It does not touch sessions, sets, snapshots or exercise identities.
   Then `supabase/migrations/20261003000009_memberships_and_account_deletion.sql` and `…0010_feedback_and_starter_splits.sql`, and (memberships, `app_settings`, `delete_my_account`). Apply both in filename order; each is additive and safe to run before the app that uses it.
   Then `…0011_weight_units.sql`: allows `profiles.weight_unit = 'lb'` and widens `session_sets.weight_kg` / `progression_increment_kg` to 4 decimal places. Existing values are unchanged; old app versions keep working.
   Then `…0012_group_workouts.sql`: adds group workouts (three new tables, a nullable `workout_sessions.group_workout_id`, and functions). Additive; old app versions keep working.
   Then `…0013_analytics.sql`: first-party analytics and the admin dashboard (new tables and functions only).
   Then `…0014_payments.sql`: paid membership (Stripe), the free-trial gate, trial reminders and free access for friends. Additive; see Payments below.
   Then `…0015_free_access_and_launch.sql`: separates free access (stays free) from early access (trial at launch) and adds the launch switch. Additive.
2. **Then deploy the app.** Old app versions keep working against the migrated database (they ignore the new columns). If the app were deployed first, the workout editor would fail to load until the migration runs, while the logger and summaries simply show no targets.
3. Offline compatibility: workouts already open on a device keep working; local records saved by the previous version have no `targets` field and load normally. The service worker is now registered per build (`/sw.js?v=<commit>`), so each deployment installs a fresh offline shell and removes the old cache; pages themselves are always fetched from the network first.

## Monitoring and analytics

- **Errors (Sentry):** off unless `NEXT_PUBLIC_SENTRY_DSN` is set (Vercel → Settings → Environment Variables, Production). Server errors are reported from `src/instrumentation.ts` (`onRequestError`), browser errors from `src/instrumentation-client.ts` and the error pages. The SDK is loaded on demand, so it adds nothing to first load. `src/lib/monitoring.ts` strips user, cookies, headers, request data and emails, and blanks invite/share tokens and auth parameters in URLs (unit-tested). Errors only: no tracing or session replay. Stack traces are minified (no source map upload).
- **Analytics (first party, migration 13):** anonymous visits to public pages (`visit`, once per tab session) and sign-up form views, recorded through `/api/track` → `track_event()`. No visitor id, IP or user agent is stored; device and country come from the request. Campaign tags (`utm_*`), Facebook ad clicks (`fbclid`, not stored) and referring sites set a 30-day `nl_src` cookie with no identifier; after sign-in it becomes the account's first-touch attribution (`record_attribution()`, new accounts only). GPC/DNT browsers and bots are skipped.
- **Admin dashboard (`/admin`):** funnel, daily visits/sign-ups/workouts, sources and campaigns, retention, feature use and memberships, from `admin_overview()` (totals only). Only accounts in `public.admins` can open it; add yourself in the SQL Editor:
  `insert into public.admins (user_id) select id from auth.users where email = 'you@example.com';`
- **Referrals (migration 18):** each trial member gets an invite link (`/?ref=CODE`, on Profile, with a nudge under the Train banner).
  - **Who referred whom:** recorded from that link (first-touch attribution), a group workout join (the host) or a copied shared split (the sharer).
  - **When it counts:** when the friend, with a confirmed email, finishes a workout with a confirmed working set.
  - **Reward:** the referrer's trial gets 14 more days, once per account, provided the friend signed up during the referrer's trial. An expired trial restarts for 14 days.
  - **Self-referrals are blocked:** the same account, the same address with a `+tag`, Gmail dots, or accounts older than 14 days.
  - **Email:** the daily trial-reminder job also emails the reward.
  - **Dashboard:** Admin → Referrals.
- **Reminder email opt-out (migration 25):** `profiles.reminder_emails` (on by default). The first-workout, trial-ending and trial-ended emails carry a signed unsubscribe link (`/unsubscribe`, asks before acting) and one-click `List-Unsubscribe` / `List-Unsubscribe-Post` headers (`POST /api/unsubscribe`, RFC 8058). Links are signed with a key derived from `BILLING_SECRET`; the daily job skips anyone who opted out. Profile → Account has a Reminder emails switch. Account emails (confirmation, password reset, free access, referral rewards) are unaffected.
- **Simpler admin dashboard (migration 24):** `admin_dashboard(days, include)` gives the top of /admin one rule for who is counted: admins, free-access friends and test accounts are left out unless ticked under “Also count”. Sections: Overview (all time), the chosen period, one visit-to-paying funnel, trial outcomes (ended → became members or didn't), ads and channels (sources grouped; double-encoded campaign names merged), sharing, and money. Breakdowns sit under More detail; tools under Manage.
- **Sign-up steps and Apple / Google sign-in (migration 23):** anonymous sign-up form steps for the dashboard (tapped Create account / Apple / Google, why a sign-up failed, inside the Facebook / Instagram app or not), accounts by sign-in method, and names from Apple / Google on new profiles. See *Sign in with Apple / Google* for switching the providers on.
- **Landing trust and first-workout nudge:** the home page shows the app in the first screen on phones (the longer description follows the screenshots), and the home and /add-weight pages have a founder section (`components/landing/Founder.tsx`, photo in `public/landing/ben.jpg`). In the logger, an untouched workout (no ticked sets, not backdated) shows **Not at the gym yet?**: *Save it for the gym* discards the empty workout and returns to Train with a "saved for the gym" note (`/train?ready=…`, counted as `cta_click` / `save_for_gym` on `/workout`); it goes once a set is ticked or with *I'm at the gym*. With cookie consent, the Pixel also gets **ViewContent** when the demo starts and **Lead** when the sign-up form is first used (`pixelStep`, once per tab), giving Meta earlier signals while sign-ups are few.
- **Trials ending (migration 32):** `admin_trials_ending(include)` groups running trials by the UK day they end (next 30 days, plus a count of later ones) and how many of those people have trained (`has_trained`). Admin → Trials shows it under the tiles (`components/admin/TrialsEnding.tsx`).
- **Billing mix (migration 33):** `admin_billing_mix(include)` counts paying members by plan, cancelling and with a failed payment, with the dashboard's "Also count" rule, so test accounts stay out of the Money section's "monthly · yearly" hint and Cancelling tile. Until it runs, the page falls back to `admin_overview`'s unfiltered counts.
- **Yesterday card (migration 34):** `admin_glance()` now leaves admins and test accounts out of every figure (payments, revenue, trials ending, cancelling, failed payments, comments), not just sign-ups and first workouts. Free-access friends still count, as before.
- **Trial extension (migration 35):** the daily job first calls `extend_untrained_trials(secret)`: confirmed trials ending within 3 days (or in the last day) whose owner hasn't trained get 7 more days, once per account (`memberships.trial_extended_at`), and the trial reminder is reset so it comes again before the new end. Each gets a plain note from the founder (`lib/emails/trial-extended.ts`); people who turned reminders off are extended without the email. Admins and test accounts are left out.
- **Invite shares (migration 36):** a trial member's invite code is made when they first open Profile, so it says nothing about sharing. The invite card now calls `note_invite_shared('share'|'copy')` when the share sheet completes or the invite is copied (stored in `invite_shares`; repeats within 10 seconds ignored), and `admin_invite_shares(days, include)` feeds the Sharing section's "Shared" tile. Before the migration the tile counts split and group links only.
- **Time of day (migration 31):** `admin_time_of_day(days, include)` counts visits, sign-ups and finished workouts (not backdated ones) by hour and weekday in UK time, with the same “Also count” rule as the dashboard. Admin → More detail → **Time of day** shows the bars with the busiest three hours (`busiestWindow`) and busiest weekday. Nothing new is stored.
- **Help & support (migration 30):** Profile → App → **Help & support** has a FAQ (`lib/support.ts`) and **Message us**. Each question is a thread (`support_threads`, `support_messages`): open (needs a reply), answered or closed. Members read only their own and write through `support_start` / `support_reply` (5 new threads and 30 messages a day at most); opening a thread (`support_open_thread`) clears its unread badge (`support_unread`). Admins work from **/admin/support** (linked from Admin and Profile with the count waiting): `admin_support_threads`, `admin_support_thread`, `admin_support_reply` (optionally closing) and `admin_support_set_status`. Each member message emails the contact address a notice with a link to the thread; each admin reply emails the member the reply with a link back (`lib/emails/support.ts`, needs `RESEND_API_KEY`). Replying to those emails doesn't reach the thread. Threads are included in the JSON export and deleted with the account.
- **Supersets (migration 29):** `template_exercises.superset_next` links an exercise to the next one; a run of links is one superset (A1, A2…, `lib/supersets.ts`). The split editor has **Superset with next**; preview, logger, summary and shared splits show the labels. Sessions snapshot the links in `start_session` (`session_exercises.superset_next`, returned by `session_document`); `sync_session` never writes them, so a started workout keeps its links and exercises added mid-workout aren't linked. In the logger, ticking a set jumps to the next exercise in the round and the auto rest timer starts only after each round. Shared, copied, duplicated and ready-made splits carry the links. Group workouts don't show supersets yet.
- **Share a workout:** the workout summary has **Share workout**, which draws a 1080 × 1920 story image in the browser (`components/ShareWorkoutButton.tsx`, data from `lib/share-card.ts`: best working set per exercise, stats and new records, with setmodo.com) and opens the phone's share sheet, or downloads the PNG where file sharing isn't supported. Nothing is uploaded; the tap is counted as `cta_click` / `share_workout` on `/sessions`.
- **Onboarding tracking (migration 28):** anonymous, detail-coded events, each once per tab session and page: `cta_click` (landing-page buttons via `TrackedLink`: hero_start, hero_try, nav_start, nav_signin, pricing_start, final_start, final_try), `scroll_depth` (quarter, half, three_quarters, bottom via `ScrollDepth`), `signup_started` (first focus in the create-account form), `consent` (accepted, declined) and `demo_progress` (three_sets, finished). `admin_engagement(days, include)` adds **Started a workout** and **Ticked a set** to the funnel (from the workout tables) and the **More detail → Before sign-up** section.
- **Try a workout and the ad landing page (migration 27):** `/try` is the real set logger on example data with no account (`src/lib/demo.ts`, `components/demo/DemoWorkout.tsx`): three exercises from Full Body A with labelled example "last time" numbers, saved only in this browser's storage. "Start free" sets an `nl_demo` cookie; email sign-ups then carry `via: "demo"`, and Train's first run offers the same split as a one-tap card (which also tags Google sign-ups). Nothing from the demo enters anyone's history. `/add-weight` is the page for the hero-image ad (same promise and screens, then Try a workout / Create a free account; not indexed). Anonymous events `demo_start`, `demo_set`, `demo_signup`; Admin → From visit to paying shows the demo line (`admin_demo`).
- **Training days and week-one check-in (migration 26):** `profiles.training_days` (ISO weekdays, 1 = Monday; null = not asked, empty = skipped). Train asks "Which days do you train?" once a split is ready and before a first workout; Profile → Account lets people change them. Until a first workout, the 9am job sends a short "your workout is ready" email on those UK days (at most 4, never on the morning of the first-workout email). 7–14 days after sign-up with no workout, it sends one plain check-in signed by the founder, from the same address with the name "Ben from Setmodo"; replies go to the contact address. Nobody gets two getting-started emails in one run; all respect the reminder-email opt-out. Admin shows how many were sent and trained after, plus which days people picked (More detail → Training days).
- **First-workout email (migration 22):** the 9am job emails, once, anyone who signed up 18–72 hours earlier, confirmed their email and hasn't logged a workout. It names their waiting workout ("Your Push workout is ready") or suggests a ready-made split. Admin → Activation shows how many were sent and how many trained within 3 days.
- **Admin money views (migration 21):**
  - **Yesterday** panel at the top (UK day): visits, sign-ups, first workouts, revenue, plus trials ending in 3 days, cancellations, failed payments and new comments.
  - **Cost per result:** type in spend from Ads Manager (a day or a date range, per campaign or per ad = utm_content). The table shows spend against sign-ups, first workouts and payers, with the cost of each. Spend over several days is spread evenly across them.
  - **Refund window:** first payments in the last 14 days (the right-to-cancel period), with a total to keep aside. Refunds made in Stripe are marked by hand here.
  - **Referrals:** "Trials extended" also shows the all-time count and how many of those members went on to pay.
- **Timed exercises (migration 20):** two more tracking modes, `duration` (holds such as a front lever or L-sit) and `added_weight_duration` (e.g. a weighted dead hang).
  - Seconds are stored in the existing reps fields: a set's `reps` is the seconds held, and a rep range is a range of seconds (up to 3600). Reps exercises keep their old limits (enforced by triggers).
  - An exercise can't switch between reps and seconds once it has logged sets.
  - The logger shows a Secs column and a hold timer (3-second count-in, buzzes at the target); Stop fills the next set, which still needs confirming.
  - Records: longest hold; charts: longest hold and total time; the CSV export has a `seconds` column.
  - Ten catalogue holds were added (front lever, back lever, planche, L-sit, handstand hold, plank, side plank, hollow body hold, dead hang, wall sit).
- **One-question surveys (migration 19):** each asked at most once per person and always skippable (a skip is stored, so it isn't asked again). Answers are in `survey_answers`, separate from "Send feedback" messages.
  - **How did you hear about us?** on Train, for accounts under 30 days old.
  - **How's it going?** after finishing a workout, from day 4 of a trial.
  - **What stopped you?** once a trial ends without a plan: on Train and the plan page, plus one email from the daily job (`/upgrade?reason=trial_ended#why`).
  - **Cancellation reason:** turn on Stripe → Settings → Customer portal → Cancellations → "Collect cancellation reason"; the webhook stores it.
  - **Dashboard:** Admin → Feedback (totals, by campaign and ad, latest comments with the email to follow up).
- **Meta Pixel (ads):** set `NEXT_PUBLIC_META_PIXEL_ID` in Vercel (Production) and redeploy.
  - Public pages then show a consent banner. The Pixel loads only after Accept, and never when the browser sends GPC or DNT.
  - It sends PageView (public pages), CompleteRegistration (sign-up) and Subscribe (paid membership, with the plan price).
  - Unset: no banner and no Pixel. Code: `src/lib/pixel.ts`, `src/lib/consent.ts`, `src/components/ConsentBanner.tsx`.
- **Saw pricing (migration 17):** one anonymous `pricing_view` event per tab session when the landing page's pricing section scrolls into view. It's shown as a step in the sign-up funnel (`admin_pricing_views()`).
- **Activation (migration 16, `admin_activation()`):** the people who signed up in the range, as a cohort.
  - It shows how far each got: confirmed email → activated a split → first workout → a second workout on a later day (within 7 and 14 days) → paid.
  - Results are overall and per campaign, with stage-to-stage rates and the median time from sign-up to the first confirmed set.
  - A workout counts only with a confirmed working set.
  - Admins are left out, and so are test accounts marked under Activation → Test accounts (`analytics_excluded_users`).

## Payments (Stripe)

**Model:** new accounts get a 14-day free trial, with no card needed. After that, membership is £3.99 a month or £30 a year (`src/lib/billing/plans.ts`).
- When a trial ends unpaid, or a subscription ends, history, progress and export stay available. Starting new workouts is paused by a trigger on `workout_sessions` (`membership_required`), and the app shows the plans instead.
- Founders, and friends given free access from `/admin`, never pay.
- Stripe Checkout and Stripe's billing page handle all card details.
- Webhooks (`/api/stripe/webhook`, signature-verified) update memberships through `billing_*` functions. These require the app's `BILLING_SECRET`; the database stores only its SHA-256. The app never holds a master database key.

**Setup:**
1. Run migration 14.
2. Generate two random secrets (for example `openssl rand -hex 32`): `BILLING_SECRET` and `CRON_SECRET`. In the SQL Editor:
   `update public.app_settings set billing_secret_hash = encode(extensions.digest('<BILLING_SECRET>', 'sha256'), 'hex');`
3. Stripe (test mode first):
   - Create a product **Setmodo** with two recurring GBP prices: £3.99 monthly (lookup key `notchlift_monthly`) and £30 yearly (lookup key `notchlift_yearly`).
   - Customer portal: allow cancelling, updating the payment method and switching between the two prices.
   - Webhook endpoint: `https://www.setmodo.com/api/stripe/webhook` (the www address: setmodo.com redirects there, and Stripe doesn't follow redirects), with the events `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted` and `invoice.paid`.
4. Vercel → Environment Variables (Production): `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `BILLING_SECRET`, `CRON_SECRET`, `RESEND_API_KEY` (and optionally `EMAIL_FROM`). Then redeploy.
5. Trial reminder email, once a day. In Supabase, enable the `pg_cron` and `pg_net` extensions, then:
   `select cron.schedule('trial-reminders', '0 9 * * *', $$ select net.http_post(url := 'https://www.setmodo.com/api/cron/trial-reminders', headers := jsonb_build_object('Authorization', 'Bearer <CRON_SECRET>'), timeout_milliseconds := 60000) $$);`
6. Go live:
   - Repeat step 3 in Stripe live mode, and swap the live keys into Vercel.
   - Then **Admin → Launch**, typing `LAUNCH`. New sign-ups start the trial, and every early-access member starts a 14-day trial that day and gets a short email. Anyone with free access is untouched. The landing page's pricing switches with it (`paid_plans_live()`).

### App Store subscriptions (iOS app)

Inside the iOS app, plans are bought with Apple's in-app purchase (App Store rules), through RevenueCat. On the website they stay Stripe. Either way the membership becomes `paid`; `memberships.billing_source` (migration 37) says which, so each is managed in the right place: Apple subscribers in their App Store account, Stripe subscribers on Stripe's billing page (inside the app only described, never linked).

- The app shows the App Store's own products and local prices (`AppStorePlanPicker`), with Restore purchases and the renewal, terms and privacy lines Apple requires. RevenueCat's app user ID is the Setmodo user ID, so a subscription follows the account.
- After a purchase or restore the app calls `/api/billing/apple-sync`, and RevenueCat calls `/api/revenuecat/webhook`. Both re-read the subscriber from RevenueCat's API and apply it (`apple_apply_subscription`), so nothing the app sends can grant access. Real (not sandbox) payments are recorded in `payments` (`apple_transaction_id`) and refunds marked, so dashboard revenue includes both.
- An App Store member is never lapsed by an old Stripe subscription, and a Stripe member never by the app. Deleting an account doesn't cancel an App Store subscription (only Apple can): the delete sheet says so and links to it.
- The Meta pixel never loads inside the app (it would need App Tracking Transparency).

**Setup:**
1. App Store Connect → **Business**: accept the **Paid Apps** agreement and add bank and tax details (Apple won't sell subscriptions until it's active).
2. App Store Connect → your app → **Subscriptions**: a group **Setmodo Pro** with two auto-renewable subscriptions, product IDs `notchlift_monthly` (1 month) and `notchlift_yearly` (1 year), priced to match the website as closely as Apple's price points allow. Add a display name and review screenshot for each.
3. RevenueCat (app.revenuecat.com): new project, add the **App Store** app (bundle ID `com.notchlift.app`) with an In-App Purchase key from App Store Connect (Users and Access → Integrations → In-App Purchase). Import both products, create an entitlement **`pro`** with both attached.
4. RevenueCat → **Integrations → Webhooks**: URL `https://www.setmodo.com/api/revenuecat/webhook`, Authorization header `Bearer <REVENUECAT_WEBHOOK_AUTH>` (a random 32+ character secret).
5. Vercel → Environment Variables (Production): `NEXT_PUBLIC_REVENUECAT_IOS_KEY` (RevenueCat → API keys → the Apple public key, `appl_…`), `REVENUECAT_SECRET_KEY` (a v1 secret key, `sk_…`) and `REVENUECAT_WEBHOOK_AUTH`. Redeploy.
6. Xcode: **+ Capability → In-App Purchase**. Test with a sandbox account (Settings → App Store → Sandbox Account on the iPhone); sandbox purchases unlock the app but aren't recorded as revenue.

**Free access vs early access:** both have status `founder`; `memberships.free_access` marks people who stay free for good.
- Admin → Free access: an existing account becomes free immediately. Anyone else is emailed an invite and gets free access when they sign up with that address (`free_access_invites`).
- The Early access list shows everyone else who signed up before launch. Each can be given free access with one tap.

## Group workouts

Train together from one shared plan (`/together`, invite links at `/join/<token>`). The host creates a group workout from one of their workouts or from scratch, edits the plan (host only) and shares the link. Anyone with the link can see the plan and join, up to 10 people. Everyone starts their own session from the plan and logs their own sets in their own history. Members see each other's chosen display names and whether each has started or finished, never weights, reps or history: sessions stay owner-only. A host's custom exercise becomes the member's own copy the first time they train it (reused afterwards, so their history continues).

## Weight units

Every weight is stored in kilograms with 4 decimal places. Profile → Weight unit (kg or lb) only changes how weights are entered and shown (`src/lib/units.ts`): a pound value typed to 0.01 lb converts to kg and back exactly, so switching units never changes logged data. Targets, records, charts and the CSV export (`weight_kg` or `weight_lb` column) follow the chosen unit; the JSON export stays in kg.

## iOS app (Capacitor)

The iOS app is a native shell around the live site (`capacitor.config.ts`): it opens `https://www.setmodo.com` (signed-in people land on Train, everyone else on sign-up), so web deploys update the app without a new App Store build. Native features are added through Capacitor plugins and called from the site when it runs inside the app; the site recognises the app by `NotchLiftApp/1` in the user agent (`src/lib/native.ts`). Bundle ID `com.notchlift.app`, iPhone only, portrait.

- `native-shell/` holds only `offline.html`, shown when the site can't be reached on first launch.
- `WKAppBoundDomains` (Info.plist) plus `limitsNavigationsToAppBoundDomains` let the site's service worker run inside the app, so offline logging works as on the web. Links to other domains open in Safari.
- Inside the app, sign-in is email or native Sign in with Apple (when `apple` is in `AUTH_PROVIDERS`); Google isn't offered, as its web redirect can't return to an embedded web view.
- App icon and launch splash are rendered by `npm run icons` (into `ios/App/App/Assets.xcassets`).

Building needs a Mac with Xcode (the project uses Swift Package Manager; no CocoaPods):

```bash
npm ci
npx cap sync ios       # copies native-shell/ and the config into the Xcode project
npx cap open ios       # opens Xcode
```

The rest countdown on the lock screen (iOS 1.4+) is a Live Activity: the `RestActivity` plugin in `ios/App/App/SceneDelegate.swift` and a `RestTimerWidget` Widget Extension target whose code lives in `ios/RestTimerWidget/` (setup steps in `docs/releases/ios-1.4.md`).

In Xcode: select the **App** target → **Signing & Capabilities** → choose your team (automatic signing registers the bundle ID), then run on a simulator or a connected iPhone. For TestFlight: **Product → Archive → Distribute App → App Store Connect**.

## Known limitations (V1)

- Email + password sign-in only (no social or magic-link sign-in).
- A custom exercise cannot be merged into a catalogue exercise afterwards (deliberately: no silent merging). If the demo incline press turns out to be a catalogue variation, future sessions can use that exercise, but past sets stay on the custom one.
- Finishing, discarding and starting workouts need a connection. The app as a whole is not offline-first.
- Conflict resolution is per workout (keep this version or the other), not per set.
- Reordering uses up/down controls rather than drag and drop.
- No drop-set structures, RIR, or weekly scheduling, by design.
