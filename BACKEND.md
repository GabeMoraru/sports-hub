# The server: set-up, cost and care

Sports Hub's server is Firebase (project `sports-hub-club`, Blaze plan): Google sign-in, Firestore, the Realtime
Database, Cloud Functions (`functions/`) and Hosting. What each part stores and answers: docs/architecture.md. The
sign-in settings are in `app.config.ts` (`firebase`); with an empty `apiKey` the app runs on sample data with no sign-in.

## Set-up, once (the owner, about 15 minutes, most of it waiting)

1. **Turn on Google sign-in.** Open
   [Authentication](https://console.firebase.google.com/project/sports-hub-club/authentication/providers), click
   **Get started** if it shows, then **Google**, switch on **Enable**, pick your email as the support email, **Save**.
2. **Run the script.** Open [Cloud Shell](https://shell.cloud.google.com/?project=sports-hub-club) (a terminal in the
   browser, already signed in as you), paste this and press return:

   ```sh
   git clone https://github.com/GabeMoraru/sports-hub; cd sports-hub && git checkout -q . && git pull && nvm install 24 && npm ci && npm run deploy:server
   ```

   It stops for you up to three times: **Authorize** (click it), a Google sign-in link for Firebase (open it, copy the
   code back), and the **SportsGameOdds key** (paste it, press return; it stays hidden and is stored in Google Secret
   Manager only).

3. **Allow the sign-in address.** Open
   [Credentials](https://console.cloud.google.com/apis/credentials?project=sports-hub-club), click **Web client (auto
   created by Google Service)**, and under **Authorized redirect URIs** add
   `https://sports-hub-club.web.app/__/auth/handler`. **Save**. It can take a few minutes to work.
4. Open <https://sports-hub-club.web.app> on the iPhone, add it to the Home Screen, sign in and pick a username.

5. Send friends that same address, or tap **Invite a friend** in Settings. They add it to the Home Screen first and sign in
   there: iOS keeps the Home Screen app's sign-in apart from Safari's, so whoever signs in in Safari signs in once more.

The script (`scripts/deploy-server.js`) turns on the Google services, makes both databases and the web app, asks for the
key, makes the key for notifications, creates a $5 budget wired to the kill switch and Google's spend caps, filters the logs, builds, and deploys rules, indexes, functions and the site. Every step
looks first, so running it again is safe, and is also how a new version of the server goes out: paste the same line.

## The site goes out by itself

Each merge publishes the site (`.github/workflows/deploy-site.yml`), and phones have it at the next opening. The server never
goes out that way: when a merge changed it, or the rules, that workflow fails and the site waits until `npm run deploy:server`
has put out both. `scripts/server-version.js` tells: the site carries the fingerprint of the server it was published with.

GitHub holds no key. Google trusts that one workflow file on this repository's `main` (Workload Identity Federation: pool
`github`, provider `sports-hub`), and only to act as `site-deployer`, whose one role is Firebase Hosting Admin. To stop it,
switch the provider off under
[Workload Identity Federation](https://console.cloud.google.com/iam-admin/workload-identity-pools?project=sports-hub-club).

## Later

- **A new SportsGameOdds key:** in Cloud Shell,
  `npx firebase-tools functions:secrets:set SGO_API_KEY --project sports-hub-club`, then the line from step 2.
- **Notifications** need nothing from you. The first run makes their key (`PUSH_PRIVATE_KEY` in Google Secret Manager) and later runs
  leave it alone. Never delete or replace it: every phone would go silent until its owner turns notifications off and on again.
- **Remove an account:** in Cloud Shell, in the `sports-hub` folder: `npm run remove-account -- theirusername`. It asks
  before it deletes their sign-in, profile, bets and settings. The same Google account can then sign up again; without this
  it cannot, even after deleting its own sign-in. To keep them out, add `--keep-out` after the name.
- **A league corrected a result after Tuesday 6:00:** `npm run correct-week -- s1-w3` in the same folder (season 1, week 3). It
  reads that week's games again, regrades the bets and puts the standings, playoffs, trophies and news right. Tiers stay.
  It says whose week changed. Run it once for each week that was final before trophies were kept, too. A correction to
  the last regular week can change who is in the playoffs, even after they have started.
- **More people:** sign-ups stop at 100. Change `MAX_MEMBERS` in the file `functions/.env.sports-hub-club` in Cloud
  Shell, then the line from step 2.
- **Everything stopped working at once?** A kill switch has probably cut the billing: see "Turning it back on" below.

## The kill switches

Google has no hard limit for a whole project, so three things stop the spending, fastest first:

1. **The usage breaker** (`functions/src/spending/`). Every two minutes it reads Google's own counts of calls, computing time,
   logs, downloads, reads and writes, prices them (`prices.ts`), and cuts the billing when this month comes to **$5**, the
   last hour to **$1**, or the last hour to 300,000 Firestore reads. A busy hour for 100 friends is under $0.20 and 60,000 reads.
   It leaves out each count's biggest minute or hour, and looks twice, 15 seconds apart, so one wrong or missing number does
   nothing. It runs beside `refreshBoards`, which no phone can call. The reason goes to the log and to `server/spending`.
2. **The budget** (`functions/src/billing.ts`). Google sends the month's real cost several times a day, some hours late; at $5
   the `stopBilling` function cuts the billing. It ignores last month's cost, anything over an hour old and anything malformed.
   An account billed in another currency is held to 5 of that currency.
3. **Google's own spend caps**, $15 each on Cloud Run and Cloud Run functions, should the first two fail. They count the free
   allowance as spent, and exist for functions only: Hosting and the databases have none. One that acts pauses the functions
   until next month, the first two switches with them.

**When the billing is cut:** functions stop, so no bets, live scores or grading. Hosting and the databases fall
back to Google's free plan: the app still opens and shows what was last saved, until a free allowance runs out (for the site,
10 GB a month). Nothing is deleted at once, but Google does not promise to keep everything while billing is off, so do not leave
it for weeks.

**Turning it back on:**

1. Read why: [server/spending](https://console.firebase.google.com/project/sports-hub-club/firestore/databases/-default-/data/~2Fserver~2Fspending)
   in Firestore, the field `why`. Wait until the flood is over, and at least an hour, or it will cut again.
2. If the month had reached its limit, raise `limitDollars` there to more than the month has cost (up to 100). It stays raised:
   set it back to 5 next month.
3. Link the billing account at [Billing](https://console.cloud.google.com/billing/linkedaccount?project=sports-hub-club).
4. If bets do not work ten minutes later, run the line from step 2 of the set-up.

If a spend cap acted instead (Google sends an email), open
[Budgets & alerts](https://console.cloud.google.com/billing/budgets), that budget, **Lift spend cap**. It can take an hour, and that
cap then does nothing more until next month.

## What it costs

Expected: nothing. For 30 people, a month (time billed = runs × seconds; CPU = seconds × 0.167 on the small instance
`gcf_gen1` with 256 MB, seconds × 1 for calls from the phone):

| What                                              | Billed seconds | CPU-seconds |  GB-seconds |
| ------------------------------------------------- | -------------: | ----------: | ----------: |
| `refreshBoards`: 43,200 runs of 2.5 s             |        108,000 |      18,000 |      27,000 |
| `runSeason`: 43,200 runs of 1.5 s                 |         65,000 |      10,800 |      16,200 |
| `pollLive`, nobody watching: 43,200 runs of 0.8 s |         34,600 |       5,800 |       8,600 |
| `pollLive`, someone watching 35 hours a week      |        513,000 |      85,700 |     128,000 |
| Calls from phones: 8,400 of 1.2 s                 |         10,000 |      10,000 |       2,500 |
| **Together**                                      |        731,000 | **130,000** | **182,000** |
| **Free allowance**                                |                |     200,000 |     400,000 |

- Live watching decides it: the free CPU lasts to about 270 hours a month with at least one person on a live game, however
  many people or games. 360 hours would cost about $1.50.
- The usage breaker: about 180,000 of 1 million free Cloud Monitoring reads.
- Calls: about 140,000 of 2 million. Schedules: 3, all free.
- Firestore, counted by `npm run rehearse:cost` with five openings a person a day (what arrives while the app stays open is
  not in it): 12 people read 17,000 on an ordinary Wednesday and 21,000 on a big Sunday; 50 people 54,000 and 102,000, of 50,000
  free. Writes stay under 3,000 of 20,000. The server's own checks are 13,000 to 18,000 of the reads; the rest is people opening the
  app: 60 to 110 reads each time with 12 people, 150 to 320 with 50, since each opening reads everyone's bets of the week.
  Over the allowance costs about $0.03 for each extra 100,000 reads. Weeks and trophies add one read each time someone opens a profile, and one write a member on
  Tuesday.
- Following players for prop bets reads a watched game's bets two or three times as it starts: a few hundred reads a day at
  most. The week's recap goes in Tuesday's write; working it out reads the games bet on, about 100, once a week, and Home
  reads a member's own history until they have opened it, for three days at most.
- Group parlays: one document a week, read once a launch and once a phone for each change. Fifty phones and a hundred changes: 5,000
  reads a week.
- The daily card: about 2,000 reads and 20 writes a day for the card itself, one read a member as each of its games starts, one
  write a pick, and 4 reads each time someone opens the app.
- Notifications, for 30 people with one phone each: about 1,000 reads and 300 writes on an ordinary day, 2,000 reads on a big
  Sunday. That is 6 to 9 reads and one write each time a member's bets are looked at, one write for each graded bet, one read each
  time the app is opened, and about 75 a day when nothing happens: in a minute without news they read nothing. Sending takes a second or two in the minutes that
  have news (about 1,200 billed seconds and 200 CPU-seconds a month) and 25 seconds at most. The push services charge nothing. For an
  hour after a kill switch has cut the billing, nothing is sent.
- Realtime Database: about 0.5 MB an hour for each phone on a live game, so 30 MB of 360 MB a day at two hours each. The
  situation and the players' numbers fit in that: a poll sends only what changed.
  The rail adds about 0.5 MB a game with ten people at it (docs/architecture.md).
  The boards' scores and prices add up to 0.25 MB an hour for each open phone on a full college Saturday.
- Box scores and the NBA's fouls add no billed time: the poller reads them (free, 25 KB each) in seconds it already spends
  waiting.
- The seconds are estimates from runs against the real feeds on a faster machine; check them after the first week under
  Cloud Run › Metrics.

### If someone floods it on purpose

The month's $5, plus what is spent before the breaker sees it: the time Google takes to show a count, then up to four minutes (it
looks every two, leaves out the biggest minute, and looks twice). Google gives the first for functions (3
minutes) and Firestore (5), and **not for Hosting and the Realtime Database**, so both are worked out for 5 minutes and for
30, the most it gives for the Realtime Database's other counts. Prices: Google's lists for us-central1, December 2026.
"1 Gbit/s" is one fast attacker; ten cost ten times as much.

| Flood                                               | Costs          | Over the $5 before the cut     |
| --------------------------------------------------- | -------------- | ------------------------------ |
| Function calls, anyone, any number                  | $4 a day       | cents                          |
| Firestore, a member: 5,000 reads a second, 1 Gbit/s | $0.95 a minute | **$9**                         |
| The site, anyone: 1 Gbit/s                          | $1.15 a minute | **$10** (5 minutes), $39 (30)  |
| Realtime Database, a member: 1 Gbit/s               | $7.50 a minute | **$68** (5 minutes), $255 (30) |

- **Function calls** are held down by themselves (`functions/src/calls.ts`): all of them share one instance, and past 600 requests
  a minute each waits a second first, so it takes about 40 a second. Google does not charge for those it turns away. The price is
  that friends cannot bet during a flood. Should an attacker find a way round the wait, 9,000 calls a second cost $0.22 a
  minute, so about $2.
- **Logs.** `scripts/deploy-server.js` keeps the request log of `call`, requests Google turned away, and the lines about refused
  calls out of Cloud Logging. Errors the functions report are kept.
- **Not capped at all:** the size of the attack, and so the last column; whatever Google still counts between the cut and the
  moment everything has stopped, for which it gives no time; and everything, if Cloud Monitoring is down, until the budget
  acts hours later.
- **Check after the first week:** in [Metrics explorer](https://console.cloud.google.com/monitoring/metrics-explorer?project=sports-hub-club), how
  many minutes behind now the last points of `firebasehosting.googleapis.com/network/sent_bytes_count` and
  `firebasedatabase.googleapis.com/network/sent_bytes_count` are. That settles the two unknown rows.

What else holds: signing up needs a Google account and works once for each; sign-ups stop at 100; one person gets about 2,000
calls a day (counted in memory, so a replaced instance starts again); synced settings are 50,000 characters each, under the
app's own names; SportsGameOdds is never asked past its allowance.

## Working on it

- `npm run test:rules` checks both rules files and `npm run test:server` the whole server, against Firebase's emulators
  (Java 21 or newer) in a `demo-` project that can never reach the real one. CI runs both, and the season below on
  another runner; `npm run test:emulators` runs all three at once. Test files run side by side, each in a project of its
  own; transactions wait for each other, since the emulator takes seconds over two at once, except inside `atOnce`
  (`functions/test/support/crowding.ts`).
- `npm run check` includes the server's types. `firebase emulators:start` plus the dev server over Wi-Fi
  (`http://<mac>.local:5173`) runs the app against the emulators.
- `npm run rehearse:season` plays a season of twelve people and ten weeks through the real server at speed, with
  `functions/rehearsal/` as the sports world: feeds down, games called off or stopped, corrections, runs killed halfway, twice
  at once and out of order, clocks changing. After every step it adds up everyone's chips and looks through another member's
  phone for anything secret. `REHEARSAL_SEED` plays another season. CI runs it.
- `npm run rehearse:cost` counts a day's Firestore reads and writes for 12 and 50 people.
- `npm run rehearse:tonight -- ana ben` is a dress rehearsal with tonight's real games: the server in the emulators, the
  built app, a phone window for each name (`scripts/rehearsal/tonight.js` says more). It reaches ESPN and nothing else.
- Only `src/kit/backend/firebase.ts` and `src/kit/backend/firebaseLive.ts` import Firebase on the phone (`eslint.config.js` enforces it). Sign-in goes by
  redirect through the site's own address, which Hosting serves at `/__/auth/`; that is why the app must be opened from
  `sports-hub-club.web.app` and not from GitHub Pages.
