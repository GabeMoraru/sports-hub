# The server: set-up, cost and care

Sports Hub's server is Firebase (project `sports-hub-club`, Blaze plan): Google sign-in, Firestore, the Realtime
Database, Cloud Functions (`functions/`) and Hosting. What each part stores and answers: docs/architecture.md. Until
`firebase.apiKey` in `app.config.ts` is filled in, the app runs on sample data with no sign-in.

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
4. **Send Claude the `firebase: {…}` lines** the script printed, to put in `app.config.ts`. They are not secret:
   `firestore.rules` and `database.rules.json` decide who sees what.
5. Open <https://sports-hub-club.web.app> on the iPhone, add it to the Home Screen, sign in and pick a username.

The script (`scripts/deploy-server.js`) turns on the Google services, makes both databases and the web app, asks for the
key, creates a $5 budget wired to the kill switch, builds, and deploys rules, indexes, functions and the site. Every step
looks first, so running it again is safe, and is also how a new version of the server goes out: paste the same line.

## Later

- **A new SportsGameOdds key:** in Cloud Shell,
  `npx firebase-tools functions:secrets:set SGO_API_KEY --project sports-hub-club`, then the line from step 2.
- **Remove an account:** in Cloud Shell, in the `sports-hub` folder: `npm run remove-account -- theirusername`. It asks
  before it deletes their sign-in, profile, bets and settings. The same Google account can then sign up again; without this
  it cannot, even after deleting its own sign-in.
- **A league corrected a result after Tuesday 6:00:** `npm run correct-week -- s1-w3` in the same folder (season 1, week 3). It
  reads that week's games again, regrades the bets and puts the standings, playoffs, trophies and news right. Tiers stay.
  It says whose week changed. Run it once for each week that was final before trophies were kept, too. A correction to
  the last regular week can change who is in the playoffs, even after they have started.
- **More people:** sign-ups stop at 100. Change `MAX_MEMBERS` in the file `functions/.env.sports-hub-club` in Cloud
  Shell, then the line from step 2.
- **Everything stopped working at once?** The kill switch has probably cut the billing (next section). Link it again at
  [Billing](https://console.cloud.google.com/billing/linkedaccount?project=sports-hub-club) once the cause is known. In
  the same month it will cut again at the next notification, because the month's cost still counts: raise
  `DISCONNECT_AT_DOLLARS` first.

## The kill switch

Google has no hard spending limit. A budget sends the month's cost to the `stopBilling` function several times a day, and
at $5 it disconnects the project from its billing account (`functions/src/billing.ts`). It ignores smaller amounts, last
month's cost, anything over an hour old and anything malformed. Google reports costs some hours late: an
ordinary mistake stops a little over $5, a deliberate flood can cost far more first (below). An account billed in another currency is held to 5 of that currency.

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
- Calls: about 140,000 of 2 million. Schedules: 3, all free.
- Firestore: about 41,000 of 50,000 reads and 4,000 of 20,000 writes on an ordinary day. The server's own checks are 9,000
  of the reads; the rest is people opening the app (about 200 reads each time). A big Sunday goes over, at about $0.03
  for each extra 100,000 reads. Weeks and trophies add one read each time someone opens a profile, and one write a member on
  Tuesday.
- Realtime Database: about 0.5 MB an hour for each phone on a live game, so 30 MB of 360 MB a day at two hours each.
- The seconds are estimates from runs against the real feeds on a faster machine; check them after the first week under
  Cloud Run › Metrics.

### If someone floods it on purpose

**There is no fixed ceiling a day.** Google sells no hard limit, so what follows is what slows a flood, and what it could cost
until the kill switch acts, hours later. Prices: Google's lists for us-central1, December 2026.

- **Functions, anyone, signed in or not.** Every callable has one instance (`placeBet` two), eight in all. Busy all day they
  cost **$17**. But a stranger's call is refused in well under a millisecond, and Google bills every call that reaches an
  instance: $0.40 a million, plus $0.50 a GB for its log lines (about 1.5 KB). One attacker sending 1,000 calls a second:
  about **$110 a day**. All eight instances kept full, at the 9,000 refusals a second each that a fast machine managed in
  a test: about **$7,000 a day**, two thirds of it log lines. Refused calls cost as much as answered ones, so the limits
  per person do not help here.
- **The site, anyone.** Hosting costs $0.15 a GB after 360 MB a day and has no limit: a steady 1 Gbit/s is
  **$1,600 a day**.
- **Members reading the databases directly.** No limit either: 5,000 Firestore reads a second are $130 a day before the
  download ($0.12 a GB); the Realtime Database costs $1 a GB downloaded.

What does hold: signing up needs a Google account and works once for each; sign-ups stop at 100; one person gets about 2,000 calls a day
(counted in memory, so a replaced instance starts again); synced settings are 50,000 characters each, under names the
app could use (the number of names is not limited); SportsGameOdds is never asked past its allowance.

## Working on it

- `npm run test:rules` checks both rules files and `npm run test:server` the whole server, against Firebase's emulators
  (Java 21 or newer) in a `demo-` project that can never reach the real one. CI runs both.
- `npm run check` includes the server's types. `firebase emulators:start` plus the dev server over Wi-Fi
  (`http://<mac>.local:5173`) runs the app against the emulators.
- Only `src/kit/backend/firebase.ts` imports Firebase on the phone (`eslint.config.js` enforces it). Sign-in goes by
  redirect through the site's own address, which Hosting serves at `/__/auth/`; that is why the app must be opened from
  `sports-hub-club.web.app` and not from GitHub Pages.
