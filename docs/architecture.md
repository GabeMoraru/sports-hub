# Architecture

How the parts of Sports Hub fit, and who owns which folder. Types are in `src/model/types.ts`; this file says where they
are stored, who may write them and what the phone may ask for. Change it in the same commit as the code.

## Parts

| Part              | Folder                  | Does                                                                               | Never                                           |
| ----------------- | ----------------------- | ---------------------------------------------------------------------------------- | ----------------------------------------------- |
| Rules             | `src/model/`            | odds math, bets, parlays, settlement, live hold, weeks, standings, playoffs, tiers | imports anything outside `src/model/`           |
| Server            | `functions/`            | reads the feeds, stores lines, accepts and settles bets, closes weeks              | trusts a price, stake or time sent by the phone |
| Data on the phone | `src/app/hub.svelte.ts` | one store the screens read; Firebase or sample data behind it                      | lets a screen see which one it is               |
| Screens           | `src/ui/`               | shows it                                                                           | holds a rule                                    |
| Scenes            | `src/ui/scenes/`        | the 3D and canvas moments                                                          | reads the store: they take plain values         |

The server bundles `src/model/` (esbuild), so both sides run the same rules.

## Sources

Each market has one owner, so the feeds never disagree on a price.

| Data                                       | Owner                                                                                   |
| ------------------------------------------ | --------------------------------------------------------------------------------------- |
| Games, scores, box scores                  | ESPN                                                                                    |
| Situation: football, baseball; the NBA     | ESPN's scoreboard, with the score; its core API                                         |
| Spread, total, moneyline, pregame and live | ESPN, provider "DraftKings" (id 100) pregame and "DraftKings - Live Odds" (id 200) live |
| NBA and MLB player props                   | ESPN                                                                                    |
| NFL and college player props               | SportsGameOdds, its `draftkings` price only                                             |

- ESPN's plain odds address may serve a copy up to 15 minutes old. Add a changing query parameter to every read.
- A missing value on either side of an ESPN live market means it is suspended.
- ESPN's situation is shown only when it holds together (`parseSituation`): out of range, against its own words, or left
  over from before a break means none. The NBA's
  fouls, bonus and timeouts have an address of their own, read every 15 seconds for a watched game. College basketball has
  none: ESPN's fields for it stay at zero.
- SportsGameOdds: 2,500 games every 30 days, 10 requests a minute. Header `x-api-key`, on the server only.
- Measured on one college football game (December 21, 2026): the live line reacted to a score in 14 to 19 seconds; the
  play-by-play showed plays a median of 35 seconds late, and once over 4 minutes.

## Stored data

There are no groups and no approval: whoever signs in with Google and picks a username is a member, and everyone is in the
same season. Firestore, readable by members only (signed in, with a member document), written only by the server:

| Path                                  | Holds                                                                                                                         | Who reads                                 |
| ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| `usernames/{lowercaseUsername}`       | who holds it: no two that look the same (I, l, 1). `freeAt`: dropped, and kept from others for 30 days                        | nobody                                    |
| `members/{memberId}`                  | `Member`                                                                                                                      | members                                   |
| `games/{gameId}`                      | `Game`                                                                                                                        | members                                   |
| `boards/{league}`                     | today's games and their pregame game lines, but for the changes since it was written ("Boards", below)                        | members                                   |
| `props/{gameId}`                      | that game's prop markets                                                                                                      | members                                   |
| `weeks/{weekId}`                      | `Week` with its `pairings`, and at the end `results`                                                                          | members                                   |
| `weeks/{weekId}/bankrolls/{memberId}` | chips left                                                                                                                    | that member; everyone once betting closes |
| `bets/{betId}`                        | `Bet`                                                                                                                         | the bettor                                |
| `publicBets/{betId}`                  | the copy of a bet others may see: once shared, once every leg's game has started, or once betting closes (whole only then)    | members                                   |
| `weeks/{weekId}/cardPicks/{memberId}` | `CardPicks`: a member's sides on that week's daily cards                                                                      | that member                               |
| `cards/{day}`                         | `DailyCard`: a day's games, their lines and results, and who took which side of each game that has started                    | members                                   |
| `cardTables/{weekId}`                 | `CardTable`: everyone's right picks of the week, and their runs                                                               | members                                   |
| `groupParlays/{weekId}`               | `WeekOfGroupParlays`: the week's tickets members build together, being built and locked. No stake is in it                    | members                                   |
| `ledger/{entryId}`                    | `LedgerEntry`                                                                                                                 | that member                               |
| `seasons/{seasonId}`                  | standings, head-to-head records, playoff bracket, the Plate's table and who holds it                                          | members                                   |
| `history/{memberId}`                  | `MemberHistory`: their final weeks (profit, record, the winners worth a trophy, the recap) and how each finished season ended | members                                   |
| `feed/{itemId}`                       | `FeedItem`                                                                                                                    | members; reactions go through the server  |

`config/push` `{publicKey}` is read by members and written by the server from its own key; `pushDevices/{memberId}/devices/{deviceId}`
(where a member's notifications go) and `pushQueue/{memberId}` (what they have not been told yet) are read by nobody.

The server keeps notes of its own that nobody can read: `server/{note}` (the SportsGameOdds budget, the member count, the spending limit, when each
game's props were read), `settlements/{gameId}` (games to grade, and when to look again) and `identities/{hash}` (which member a
Google account became, or that the owner keeps it out, under a SHA-256 of Google's account number; never the email). A stored bet also carries a few
fields for the server's queries (`StoredBet` in `functions/src/server.ts`); no answer or public copy has them. `games/{gameId}`
changes when a game's state, start or final score does; the running score is in the board's changes and in `live/`.

A member's `history` is written in the same batch as the week's `results`, so it says nothing before the week is final. The
phone holds only the member's newest 100 bets: weeks and trophies come from the history first, and from those bets for the
week being played or a week without a record. `src/model/honours.ts` works both out. `functions/src/weeks/correctWeek.ts`
(owner only, BACKEND.md) grades a final week again and works out everything after it anew: results, history, standings,
bracket and news, but not the tiers. It is also how a week that was final before histories existed gets its records.

A shared bet may carry one `pickReason` of the five in `src/model/pickReasons.ts`; the server refuses anything else, and drops it
from a bet that is not shared. There is no free text anywhere.

Tails and fades are counted when a week goes final (`src/model/follows.ts`): `follows` in a member's week says how their bets on
each other member's picks went, `timesTailed` how often theirs were tailed. Counts, never chips. The phone adds the week being
played from the bets it holds, less results not seen yet; weeks from before these fields are missing from the counts, or come
from my own newest bets. A bet's id begins with its bettor's, so a link to it says whose it was (`bettorOf`).

`Member.photoUrl` is Google's own address or empty. The phone shows only what stands there (`Face.svelte`), never the photo of the
signed-in account: whoever left the box unticked has none, on their own phone either.

The run that settles a final opens the next season in the same moment, so a phone finds the champion in the season before
the one being played: `showSeason` reads that one document until the member has watched the crowning (`src/app/crowning.ts`)
and, if they had a place in it, the end of the Plate (`src/app/plate.ts`).

The Plate (`src/model/plate.ts`) is for everyone but the two finalists: the best average weekly record over the playoff
weeks wins it. `advanceSeason` (`functions/src/weeks/season.ts`) works its table out in the batch that settles each playoff
week: `plate` on the season, `plateWinnerId` in every member's `history`, one line in the feed. The next season carries the
winner as `plateHolderId`, for the nameplate. `correctWeek.ts` works all of it out again. With fewer than four members, or
no bracket, there is no Plate.

A week's `recap` (`WeekRecap`, `src/model/recap.ts`, about 1.3 KB) is worked out by the server as the week goes final,
because it draws on bets and games the phone does not hold. It names others only by member id and only with what is public
by then. `recapWords.ts` turns it into at most six beats on the phone; `src/app/recap.svelte.ts` offers the newest on Home
once, for three days, after my own results are seen and my rival has been told. Whoever watched that week's turnover does not
get the beat about what everyone was on again.

Realtime Database: `live/{gameId}` holds `{gameId, game, markets, checkedAt, followedSince, players}`, `playing/{league}/{gameId}` is true
while a game is on (the server's own: it looks for watchers on these games only), `members/{memberId}` is true for each member
(its rules cannot see Firestore), and `watching/{gameId}/{memberId}` is written by a phone
while it shows a live board (removed on disconnect); nobody can read it. `rail/{gameId}/{memberId}` is who is at a game's rail ("The rail", below). The live poller reads only games someone watches or has a live bet on.
A phone may read one game of `live/` at a time, and a node goes a day after it was last read (`forgetOldLiveGames`).

- `game.situation` (`GameSituation`) is only here, never on a board: it changes with every play. No situation, no key.
- `players/{playerId}` is `PlayerStats`, for players somebody has an open prop bet on and only the statistics bet on, never
  who or how many. The box score is read every 30 seconds at most, and once more as the game ends. Who to follow is
  looked up once a game and noted in `server/propSubjects/{gameId}`: props close at the start.
- A graded prop keeps its number with the bet (`BetLeg.statValue`), so its reason needs no box score. A bet without it, or
  a live node without either field, shows what it showed before.

### Boards

Firestore sends a changed document whole, and a college Saturday's board is 200 KB that changes every minute. So
`boards/{league}` is written only now and then, and `boardChanges/{league}` in the Realtime Database holds what differs
since: `{since, checkedAt, games, markets}`, of a game only the changed fields. `since` is the document's `writtenAt`:
changes that name another copy are left alone, so the two may arrive in any order. `withChanges` (`src/model/board.ts`)
puts them together, on the phone and on a server that starts cold. The document is written again when a game comes or
goes, when the changes pass a quarter of its size, or when the changes stored are not its own (a run cut off between the two
databases, two instances for a moment). A Saturday of 132 games, simulated: 6.7 MB an hour for each open
phone before, 0.4 after.

## What the phone can ask

One callable function, `call`, answers `{name, input}` for every call below (`functions/src/calls.ts`): one door means a
flood fills one small instance. Each returns a value or throws a code the interface has words for.

| Call                                   | Input                                                                                                                                                                                          | Returns                                                                |
| -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| `placeBet`                             | `requestId`, legs as `{marketId, side, seenLine, seenPrice}`, `seenSameGamePrice?`, `stake`, `useBoost`, `isAllIn`, `isShared`, `pickReason?`, `tailedBetId?`, `fadedBetId?`, `groupParlayId?` | the `Bet`: `open` pregame, `pending` live, or `oddsChanged`            |
| `answerOddsChange`                     | `betId`, `accept`                                                                                                                                                                              | the `Bet`                                                              |
| `createProfile`                        | `username`, `usePhoto`                                                                                                                                                                         | the `Member`; claims the username in one transaction                   |
| `changeUsername`                       | `username`                                                                                                                                                                                     | the `Member`                                                           |
| `openGame`                             | `gameId`                                                                                                                                                                                       | nothing; refreshes that game's props when they are over 10 minutes old |
| `react`                                | `feedItemId`, `reaction` or null                                                                                                                                                               | nothing                                                                |
| `shareBet`                             | `betId`                                                                                                                                                                                        | nothing                                                                |
| `pickCardSide`                         | `cardId`, `gameId`, `side`                                                                                                                                                                     | nothing                                                                |
| `addToGroupParlay`                     | `groupParlayId` or null (starts one), `marketId`, `side`                                                                                                                                       | the `GroupParlay`; a second pick takes the place of my first           |
| `takeBackGroupPick`, `lockGroupParlay` | `groupParlayId`                                                                                                                                                                                | the `GroupParlay`, or null once its last pick is off                   |
| `savePushDevice`                       | a `PushDevice`                                                                                                                                                                                 | nothing; sent at every launch, and free of writes when nothing changed |
| `removePushDevice`                     | `deviceId`                                                                                                                                                                                     | nothing                                                                |
| `sendTestPush`                         | `deviceId`                                                                                                                                                                                     | nothing; "Notifications are on", to that device only                   |

Codes: `marketSuspended`, `marketClosed`, `oddsChanged`, `notEnoughChips`, `stakeTooSmall`, `gameLimit`, `liveGameLimit`,
`bothSides`, `sameGameParlay`, `sameGameTied`, `sameGameUnpriced` (below, "Same game parlays"), `tooManyLegs`, `noBoostsLeft`, `allInUsed`, `bettingClosed`, `notAMember`, `groupParlayGone`, `groupNotOn`, `groupParlayLocked`, `groupGameTaken`, `groupParlayOpen`, `groupParlaysFull`,
`groupTooShort`, `groupNotStarter` (below, "Group parlays"), `noOtherSide` (the
prop is priced one way only, so it cannot be faded), `pickLocked` (that game of the daily card has started or is off it), `usernameTaken`, `usernameNotAllowed`,
`usernameChangedRecently` (one change every 7 days; `details.retryAt` says when the next may be), `signUpsFull` (100 members),
`alreadySignedUp` (this Google account is or was a member under another sign-in; the owner can let it back in), `tooManyRequests` (a limit a minute and a day, and 200 bets a week).
Every refusal carries its code in `details.code`. A pregame `oddsChanged` also carries `details.legs`, the fresh
`{marketId, side, line, price, otherPrice}` of each leg, and places nothing; a better price at the same line is simply taken.

`requestId` makes a retry safe: the same id never places two bets. The phone keeps one per set of picks until it sees the bet,
and takes a call that has no answer after 15 seconds, or only the SDK's `internal`, for a lost connection: the bet may be placed.

## How old a price may be

The rules engine does not look at a price's age; the server does. A pregame game line is read from ESPN for every bet and must
be under 12 seconds old when the bet is stored, or it is read again. An ESPN prop may be 30 seconds old, a SportsGameOdds one 3
minutes. When the source does not answer, or the budget is spent, the bet is refused (`marketSuspended`). At the end of a live
parlay's hold a prop copy of up to 10 minutes will do when the budget is spent: the bet was placed on it.

SportsGameOdds events: 300 a day and 2,100 a month for opening games, 2,400 a month with bets. Opening games may use 30% of
their month at once and the rest day by day. One member sets off at most 8 reads a day by opening games, and then sees the stored
copy; and 20 by betting on props, after which a prop needs a copy someone else refreshed (else `marketSuspended`, never an old
price). A game's first read looks for its
id among up to 20 games starting at the same time and stores all their props; later reads cost 1, and so does an empty answer
or a refusal.

## A live bet

1. The server takes the stake and stores the bet as `pending` with the price the bettor saw.
2. It waits the league's hold (20 seconds for the NBA, 30 for the others), then reads a fresh price. Measured on
   December 21, 2026, from a score to the first move of the live line towards the team that scored: NBA 48 scores, half within
   7 seconds, the slowest 11; NCAAB 17 scores, half within 6 seconds, three took 16, 22 and 77; NFL 3 scores, 13 to 18
   seconds. NCAAF had too few to say, and MLB is out of season. The play-by-play comes much later, 34 to 47 seconds at the
   median, so it can only check afterwards.
3. Same line and the same or a better price: `open`, at the new price. A worse price or another line: `oddsChanged`; the new terms
   are in `offer` for 30 seconds, and accepting starts a second hold of 20 seconds. Suspended: `rejected`, stake returned.
4. Later, when the play-by-play catches up, a bet placed after a scoring play that the accepted price had not yet
   reflected is `void` ("placed after the score"). Sportsbooks call this past posting. A line move counts as the reaction
   from 3 seconds after a basket on, 10 after any other score (`FASTEST_REACTION_MS`): earlier, it was about something else. When the server was not yet following
   the game, a line that still stood as it did at the tap counts as not having moved since.

## Notifications

What travels is agreed in `src/model/push.ts`; the server's half is `functions/src/push/`. Standard Web Push, straight to
the browser's own push service (Apple's, Google's, Mozilla's or Microsoft's, and no other address), encrypted for the one
device. The payload is written twice in one message: for the service worker, and as Declarative Web Push, which an iPhone from
iOS 18.4 on shows by itself and whose tap opens the site's address with `?open=`.

| Kind           | When                                                                                             | Says                                                                                                          |
| -------------- | ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------- |
| `oddsChanged`  | a held live bet came back at other odds; at once, at any hour, for as long as the offer stands   | the pick, and the seconds left to accept or decline. Not to someone with a live board on screen (`watching/`) |
| `results`      | the last game in play or starting within two hours, of all a member's bets, is graded            | how many bets settled and are not watched yet                                                                 |
| `betsRevealed` | betting closes for a week with bets                                                              | that everyone's bets are visible; the tap opens the turnover, or the table once that is watched               |
| `playoffs`     | a week goes final that seeds the bracket or decides a round; the season is won (to every member) | whom I play, or only that the bracket is set; that there is a champion, never who                             |

- **Nothing gives a result away.** A win, a loss, a push and going broke are told with the same bytes in the same minute. A parlay
  that is lost early waits for its last game, as one still alive does. While a member has results to watch, everyone who could
  have gone through hears only that the bracket is set. `badge` is there only when the phone's synced list of watched results is.
- **Quiet from 23:00 to 9:00** on the device's own clock, except for changed odds. What waited comes as one message at 9:00. Three
  a day at most. A phone that is off is not told after 23:00: the push service drops it.
- **Nobody is called back.** Practice bets, which follow going broke, make no notification, and no text invites a bet.
- **Once.** What a device has been told is stored before it is sent, so a run that repeats or overlaps says nothing twice; one cut
  off in between says it never. A failed send is tried once more, a dead device (404, 410) is deleted.
- **Beside the work, never in its way.** Results and news are queued in the transaction or batch they belong to, and sent by
  `runSeason` last of all. The poller goes on while changed odds are sent. Without the key the server writes and sends nothing.

## The daily card

`src/model/dailyCard.ts` says what it is, `dailyCardRules.ts` how it works; `functions/src/cards/` runs it. No chips, no part in
the standings, nothing to push.

- **Posted** once a sports day (6:00 to 6:00 in New York), from 8:00 on, as soon as three games at least an hour away have a line
  (`chooseCardGames`). Each league's closest game first, then the closest of the rest, up to five; half-point spreads before
  whole ones. Closeness is the spread against how far that league's results usually land from it; a baseball game, or one without a
  spread, goes by the moneyline and is just who wins. The line is frozen on the card. With fewer than three there is no card.
- **Picked** through `pickCardSide`, changed until the game starts by the server's clock, `games/{gameId}` and the card. Sides are
  kept in `weeks/{weekId}/cardPicks/{memberId}`, which only their owner reads.
- **Shown** as the game starts, in one write to the card. That transaction reads the picks, and a pick's transaction reads the
  card, so a pick made in the same moment is either shown or refused. Shown is locked for good.
- **Graded** by `runSeason` from `games/{gameId}`: every minute while a card's game is on, every ten before, hourly once decided, for
  a corrected score. A push, a called-off game or one moved to another day is off the card. Five hours after a start without a final, the
  feed is asked itself.
- **Counted** anew from the week's cards each time something changes (`playCards`): rows, runs and the clean cards in the feed. A
  run goes by the order games start in, over any number of days; a day not played leaves it alone. The first card of a
  week carries the runs over (`carried`), so an old week is never read again.
- **Closed** by `finalizeWeek` (`closeCards`): what never finished is off, the best eye goes into the feed (nobody when more than three
  tie) and each member's `history` (`card`). When that keeps failing, the week goes final without them after 15 minutes. `correctWeek` leaves the cards alone.
- **On the phone** (`src/app/dailyCard.svelte.ts`): the two newest cards and my picks are always watched, the table only while a
  screen shows it. A graded pick does not wait for results not seen yet: it says no more than the game's score, which is never hidden.

## Before betting closes

Nothing others can read may hint at a stake, a payout or a bankroll. `publicBets` has null for `stake`, `payout`, `isAllIn` (every
chip left) and `isPractice` (no chips left). In the feed, a big win is a price of +300 or longer, whatever the amount; shared
bets, big wins and bad beats of practice bets look like anyone's; "went all in" and "is out of chips" are posted when betting closes.

## The turnover

Once betting has closed, `src/model/turnover.ts` works out what the week's public bets and bankrolls have to tell: everyone's
slips, the pick most people share, the open game with the biggest split, the All Ins, the places. It reads only what the
phone already holds and is fixed as the show opens. Practice, void and rejected bets are left out. Two members' picks are
the same by `questionOf` (`src/model/recap.ts`), whatever line each took, and opposite by `areOpposite`. It is offered on
Home after my own results (`src/app/turnover.svelte.ts`), once, and can be watched again from Standings until the next
week opens. A `betsRevealed` notification keeps its place, `standings`: the phone opens the show over the table while it is
unwatched. A beat about a rival belongs in `turnoverOf` before the places, with a picture in
`src/ui/parts/turnover/pictures.ts`.

Public is not yet seen. Until a member has watched everyone's profits turn over (in the turnover, on the table or in the home
stretch), no other screen says anything of the others' chips: `areEveryonesProfitsOut` in `src/app/table.svelte.ts` is the
one rule, and `shownProfitIn`, `shownOtherBets` and the feed (`feedBeforeCrowning`) go by it.

Who tailed or faded a settled bet of mine (`followersOf` in `src/model/follows.ts`) comes from this week's public bets alone.

## The rail

Whoever has a live game's screen in front of them is at its rail: the others there see their name, and can throw one of the
four reactions, which flies for everyone at once. It is on the game screen only: the home stretch follows several games.

- `rail/{gameId}/{memberId}` in the Realtime Database is `{at, reaction?}`: presence, and the newest slip thrown. `at` is the
  server's time, always. The phone writes its own entry and no other; members read one game's at a time. The rules take one
  of the four reactions, 2 seconds after the entry's last change at the soonest (the phone waits 2.5), and nothing else: no
  text, no history, nothing in the feed.
- **It is not `watching/`**, which a phone also writes for a game it only holds a live bet on. That one says who may have a
  bet, so nobody can read it.
- An entry goes when the screen is left, the page is hidden, the game ends or the connection is lost. A phone that sleeps before
  it could say so is gone once the server gives its connection up, within a minute or so. When that older connection ends after
  the phone is back, the new entry goes with it and is put back (`setWhileConnected`).
- A slip flies only if it was seen to change, and is under 6 seconds old (`throwsBetween`, `src/model/rail.ts`): coming in, or
  back after a gap, throws nothing old.
- **Cost**: at the rail a phone adds one listener on the connection it already has, one write to come, one to go and one for each
  slip; no Firestore, no function. A change reaches everyone there in about 150 bytes, not measured on the wire. Ten people who
  throw 30 each: about 0.5 MB a game. Fifty who throw 60 each: about 23 MB, of 360 MB free a day. Fifty who throw as often as the
  rules let them: about 190 KB a second.

## The swing

`lookForSwing` (`src/model/swing.ts`) compares what a phone sees of an open leg with what it saw before. A crossing to the winning side
is marked once and then rests two minutes, in which another only turns the flap; the other way it always only turns. Only a
score higher than any seen before counts, so one that is taken back and given again is silent (and so is a real one until it
passes the score taken back). A first look, a saved copy, or prices that had stopped coming (`quietLive`) start over without a
word. It reads what the store holds already and costs nothing.

## The home stretch

From closing to the last settled bet, `src/app/stretch.svelte.ts` works out everyone's profit if the games ended now, from what
the phone already holds: the league boards, the week's public bets, the bankrolls. It starts no watch, so it costs no read. A
board's score can be a minute old. A player prop counts as still riding unless its game is one the phone follows for a bet of
its own. The rules are in `src/model/stretch.ts`. My results that come in while it is open count at once there and stay unseen
everywhere else; results already waiting are seen first.

## A game called off

Postponed or canceled: the game takes no bets as soon as the server sees it (`marketSuspended`: it may be back on), and live bets
in their hold are turned away. Its bets are void only once ESPN has said the same for 60 minutes without a break, looked at every
10 minutes; another state, or 20 minutes without a look, starts the hour again. A void is final.

## A baseball game cut short, and who started

DraftKings' rules, whose prices these are. A game that is officially over before nine innings (`isShortened`: ESPN's inning
and its "Final/6" agree, five to eight) keeps its moneyline. Totals and props stand only if they were decided: the number
was passed, or the player had been taken out. Everything else is void, spreads always. The feed must say so for the same
60 minutes as a game called off. A prop bet before the start is void if its player was not in the starting lineup, as the
box score marks it, and only when that team's nine batters and one pitcher add up.

Not covered: a game stopped during the ninth inning reads "Final" like any other and is graded in full. A suspended game is
a game called off, though DraftKings waits two days for it. Seven-inning doubleheaders are gone since 2022; ESPN never
marked them, so they would read as cut short.

## House limits

Weekly bankroll 1,000. Stake 25 or more. 250 per game across every bet and parlay touching it, 100 of it live. One All In a
week, exempt from the per-game limit. Three 30% boosts a week, on the first 100 chips, single bets at +200 or shorter,
and one more on the boosted game.
Parlays 2 to 6 legs, one per game, or a same game parlay: two legs of one game and nothing beside them, whose stake
counts once against the game's limit. A week counts with five settled bets and 600 chips that count. A bet adds the smaller
of its stake and what it would win at the price it was taken at, rounded down: 100 chips at -500 add 20, at -110 90, at
+150 100. A win, a loss and a push add the same, a boost nothing; a parlay is one bet at its combined
price, as taken (`countingChips` in `src/model/limits.ts`, the only place that says it).

A void counts for nothing while it can still be replaced. One that comes once betting has closed (a player who sat out on
Monday night, a game that never finished) counts as if it had settled, two a week at most (`countedOn`, the same file: the
server, the week's table and the counter on Home all ask it). Two, because a void risks nothing: otherwise late bets on
doubtful players would make a week count for free. A bet placed after the score never counts (`isPastPosted` on its leg),
nor does a rejected or practice one. With nothing else settled the week is a missed one. A void is final and keeps its
time (`settledAt`), so a corrected week comes out the same.

An All In is still held to 100 live chips, and must be every chip left. Backing opposite sides is refused at any line, across
bets and parlays; the moneyline and the spread count as one question, and so do a player's points and points + rebounds +
assists. Payouts round down to a whole chip and stop at 1,000,000.

## The rival of the week

Drawn by the server in the write that opens the week (`pairRivals`, `src/model/rival.ts`): `pairings` on the week, each two
member ids, or three once when the count is odd. For pride only: no chips, odds or standings come of it.

- **Who.** Members with a settled bet in the last two weeks, or who joined since last week opened, so nobody draws an empty
  account. Whoever joins later has a rival from the next Tuesday on. In the playoffs only those out of the bracket.
- **With whom.** The nearest in the standings, looked for up to four places down, and not one of last week's rivals unless
  nobody else is there. A season's first week is a draw by a number made of the week's and the member's id. The same
  members and results always give the same pairs.
- **Who wins.** A week that counts beats one that does not, as in the playoffs; then the higher profit; the same is a tie.
- **What is kept.** `rivals` in each member's `history` for the week: `{memberId, profit, isCounted}` of whoever they were
  drawn against. The running series is the season's head-to-head record, where only weeks both counted are; nothing else is
  stored. `correctWeek.ts` writes `rivals` again with the week, and leaves later draws as they were played.
- **Someone who left** stays in the week's `pairings`. The phone and the results pass over them, so the other one of a pair
  has no rival that week. Weeks and histories without either field are from before there were rivals.
- **On the phone** (`src/app/rival.svelte.ts`) nothing names a rival while results of a final week wait to be seen: being
  drawn in the playoffs tells that I am out. Nor before the draw has been watched, or betting has closed. Until betting
  closes neither profit is in what the screen gets. In the home stretch both are what `src/model/stretch.ts` works out.

## Same game parlays

Two picks from one game, before it starts, on one ticket at one price (`src/model/sameGame.ts`; the phone and the server run
the same code). Only two, and no other game's leg beside them: a third pick would need three correlations at once, and a
mixed ticket two kinds of price.

- **Which pairs.** A side (spread or moneyline) with the total, either with one player prop, or two props of different
  players. `sameGameTied`: a side twice, one player twice, the same market twice, or a pair whose price would be no longer than
  one of its picks alone. `sameGameUnpriced`: a leg priced one way (no second side to take the margin out by, so no
  touchdowns or home runs), a college player (no feed keeps the lines they had), or a side that is laying or getting more than
  20.5 or is likelier than 90% either way, or two picks longer together than any price a bet may have (+100000). `sameGameParlay`: more picks, another game, or a live line.
- **The price.** Each leg's fair chance from both its sides' prices; the chance of both on a bell surface with the pair's
  correlation; both legs' margins on top. Never longer than the two prices multiplied, so a pair that works against itself pays
  like any parlay. The correlations are upper bounds in the bettor's favor, by league, statistic and direction (`TOGETHER`).
- **Where the bounds come from.** `scripts/measure-same-game.js`: finals, box scores and closing lines from ESPN, NFL since
  2022, NBA and MLB with the prop lines they had. What it found is in `test/fixtures/same-game-correlations.json`, and
  `test/model-same-game.js` fails when a pair could pay a bettor at the strongest correlation measured in any group of it.
- **What is stored.** `Bet.sameGamePrice`, beside the legs at their own prices. Every sum of a bet's money asks `pricesOf` or
  `priceOf` (`src/model/odds.ts`), never the legs. A bet without the field is priced by its legs, as all were before.
- **When a leg pushes or is void** the other stands at its own price, as taken.
- **Agreement.** The phone sends the price it showed (`seenSameGamePrice`): it also moves with the sides not picked. A worse
  one, or none, is `oddsChanged` with fresh numbers.

## Group parlays

One ticket several members build, a pick each, which each of them may then bet with their own chips (`src/model/groupParlay.ts`;
`functions/src/bets/groupParlay.ts`). All of a week's are in one document, so a phone reads one and listens to one.

- **Building.** Anyone starts one with a pick. Others add one pick each: pregame, this week, no two on one game. Until it is locked
  a pick can be swapped or taken back. A pick on a game called off comes off.
- **Locking.** By whoever has been on it longest (that is who started it, until they take their pick back), from 3 picks on, or by
  itself at 6. Nothing on it changes after that. Not locked when its first game starts, or as betting closes, it has lapsed.
- **No clock runs for it.** Phone and server work out from the games and the time whether one has lapsed (`groupStage`); the
  next change to the document drops it.
- **Betting it** is `placeBet` with a `groupParlayId`: the same rules, limits and prices as any parlay, and no boost. The server
  checks that the ticket is locked, that the bettor has a pick on it, and that the legs are its picks, before the start and at
  today's lines. The bet is shared whatever `isShared` says, and keeps whose pick each leg was (`Bet.groupParlay`). Others may tail
  such a bet like any other.
- **Who has it** is read from the bets, never written on the ticket. "2 of 4 have it" names nobody.
- **Limits.** One being built per starter, 3 a week each, 12 a week in all: that bounds the document (about 0.5 KB a pick). The
  calls: 10 a minute, 60 a day, 40 to lock.
- **Cost.** A change is one write, two reads and one for each game on an open ticket, and one read on every phone listening: fifty phones and a
  hundred changes a week make 5,000 reads. A pick's game line is one read from ESPN; a prop comes from the stored copy, so it uses no
  SportsGameOdds event.
- **Told once.** News of one group parlay is one story in the feed, whatever price each took it at. While my own result waits, the
  others' news of the same ticket waits with it. A lost one no longer says whose pick was whose.
- `removeAccount` takes their pick off an open one, and leaves it nameless on a locked one.

## The boosted game

Picked by the server as the week opens: Sunday's last NFL game. Without one, the last Sunday game of the first league that has
any, in the order NBA, college football, college basketball, MLB; games starting together go to the lowest ESPN id. No Sunday
games: none. When Sunday's schedule cannot be read as the week opens, the pick is made at the next look.

It gives every member a fourth 30% boost that works on that game only, under the same terms as the others. The first boost
used on the game is that one, so it never costs one of the three (`boostsLeftOn` in `src/model/limits.ts`).

## Results not seen yet

A result is seen in the reveal. Until then nothing on the member's own phone gives it away, whether it is good or bad: the
bankroll and the week's profit are dark, that week is face down on Profile and its trophies wait, their row in the week's
table has no place, their own news stays out of the feed, and the bet's own ticket stays open. Once that week is final,
the season's table, the bracket, their record and their head to heads wait too (`isMySeasonHeld` in
`src/app/unseenResults.svelte.ts`). A game's score is never hidden. The bet slip always works with, and says, the true
amount. Nobody out of chips is offered a bet meanwhile. The show of a place in the playoffs, or of a round won, waits for the same
(`isClinchWaiting` in `src/app/crowning.ts`).

## Notifications on the phone

`src/model/push.ts` is the agreement with the server. The phone's half:

- **Who gets them.** The device keeps its id, whose notifications it gets, the choices and whether it was offered them, on
  the device only, never synced (`src/app/push/device.svelte.ts`). The address is made with the key in `config/push`, and
  renewed and saved again at each launch: iPhones do not say when one lapses. Signing out, another account, or nobody
  signed in ends the address on the phone itself, so it holds even when the server cannot be told.
- **Without a key** nothing offers them: no row in Settings, no line on the slip.
- **Two ways in.** iPhones from iOS 18.4 show the push themselves (Declarative Web Push): `public/sw.js` does not run, and a
  tap loads `siteUrl?open=<place>`, also over an open app. Elsewhere `sw.js` shows it, and a tap messages the open app or
  opens that address. A place is one of `notificationPlaces` in `app.config.ts`; anything else opens the app as always.
- **Arriving.** The place leaves the address at once and is kept up to an hour, through a sign-in or a reload onto a new
  build (`src/app/notifications.svelte.ts`). `src/app/push/leftOff.svelte.ts` keeps the slip, bets still being sent and the
  screens as the page goes, so an open app loaded anew for a tap goes on where it was, with the place on top.
  `src/app/push/arrive.svelte.ts` goes there once its news is in, or says on the tab that it has passed.
- **The number on the icon** is set by the page to the results not seen yet, since iOS may have set it with no worker running.

## Season rules

- A week with no bets is a 40% record. One with some but too few settled (under five, or under 600 chips that count) gets 40% or what
  its profit earned, whichever is worse, so quitting while behind gains nothing. Weeks that do not count are nobody's
  opponent.
- The 600 and the rest are simulated game by game, winnings bet again, among 12 members with a fair title share of 8.3%.
  Doing no more than a week needs, without any eye for a line, one member wins 13% of the titles on favorites (250 each),
  18% on coin flips at -110. The strongest plan found wins 30%: coin flips with the three boosts, stakes raised while
  behind, a late All In, and nothing more once the week counts and is 200 up. It is steadiness against members who bet
  whatever happens, and it wears off as others learn it: 18% each with four on it, 9% with eleven.
- No simple rule was found that rewards an eye for a line over stopping ahead. Fewer boosts, no All In or only an early
  one, eight bets, or a head start for the higher seed leave the plan at 28 to 31% and the best steady bettor where they
  were. 900 chips or more make both win over 35% and leave half as many casual weeks counted, or fewer. So the rules stay.
  How real members bet is not known: look again after a season.
- Standings average the weekly win shares. Four counted weeks of the seven are needed for the playoffs, and only members who
  have played set the bracket's size, so late or empty accounts neither take nor add a seat.
- In the playoffs a week that counts beats one that does not; a tie goes to the higher seed.
- `node scripts/simulate-season.js` plays 2,000 seasons on these rules, and fails when one of those plans wins more than it
  did or hardly ever makes a week count.
