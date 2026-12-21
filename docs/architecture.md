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
| Spread, total, moneyline, pregame and live | ESPN, provider "DraftKings" (id 100) pregame and "DraftKings - Live Odds" (id 200) live |
| NBA and MLB player props                   | ESPN                                                                                    |
| NFL and college player props               | SportsGameOdds, its `draftkings` price only                                             |

- ESPN's plain odds address may serve a copy up to 15 minutes old. Add a changing query parameter to every read.
- A missing value on either side of an ESPN live market means it is suspended.
- SportsGameOdds: 2,500 games every 30 days, 10 requests a minute. Header `x-api-key`, on the server only.
- Measured on one college football game (December 21, 2026): the live line reacted to a score in 14 to 19 seconds; the
  play-by-play showed plays a median of 35 seconds late, and once over 4 minutes.

## Stored data

There are no groups and no approval: whoever signs in with Google and picks a username is a member, and everyone is in the
same season. Firestore, readable by members only (signed in, with a member document), written only by the server:

| Path                                  | Holds                                                                    | Who reads                                                                                                      |
| ------------------------------------- | ------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------- |
| `usernames/{lowercaseUsername}`       | who holds it, so two people never share one                              | nobody                                                                                                         |
| `members/{memberId}`                  | `Member`                                                                 | members                                                                                                        |
| `games/{gameId}`                      | `Game`                                                                   | members                                                                                                        |
| `boards/{league}`                     | today's games and their pregame game lines, one small document           | members                                                                                                        |
| `props/{gameId}`                      | that game's prop markets                                                 | members                                                                                                        |
| `weeks/{weekId}`                      | `Week`, and at the end `results`                                         | members                                                                                                        |
| `weeks/{weekId}/bankrolls/{memberId}` | chips left                                                               | that member; everyone once betting closes                                                                      |
| `bets/{betId}`                        | `Bet`                                                                    | the bettor; others when shared, once every leg's game has started (stake hidden), or once betting closes (all) |
| `publicBets/{betId}`                  | the copy of a bet others may see now, without stake until betting closes | members                                                                                                        |
| `ledger/{entryId}`                    | `LedgerEntry`                                                            | that member                                                                                                    |
| `seasons/{seasonId}`                  | standings, head-to-head records, playoff bracket                         | members                                                                                                        |
| `feed/{itemId}`                       | `FeedItem`                                                               | members; reactions go through the server                                                                       |

Realtime Database: `live/{gameId}` holds the game's live markets and score, `watching/{gameId}/{memberId}` is written by a phone
while it shows a live board (removed on disconnect). The live poller reads only games someone watches or has a live bet on.

## What the phone can ask

Callable functions. Each returns a value or throws a code the interface has words for.

| Call               | Input                                                                                                                                   | Returns                                                                |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| `placeBet`         | `requestId`, legs as `{marketId, side, seenLine, seenPrice}`, `stake`, `useBoost`, `isAllIn`, `isShared`, `tailedBetId?`, `fadedBetId?` | the `Bet`: `open` pregame, `pending` live, or `oddsChanged`            |
| `answerOddsChange` | `betId`, `accept`                                                                                                                       | the `Bet`                                                              |
| `createProfile`    | `username`, `usePhoto`                                                                                                                  | the `Member`; claims the username in one transaction                   |
| `changeUsername`   | `username`                                                                                                                              | the `Member`                                                           |
| `openGame`         | `gameId`                                                                                                                                | nothing; refreshes that game's props when they are over 10 minutes old |
| `react`            | `feedItemId`, `reaction` or null                                                                                                        | nothing                                                                |
| `shareBet`         | `betId`                                                                                                                                 | nothing                                                                |

Codes: `marketSuspended`, `marketClosed`, `oddsChanged`, `notEnoughChips`, `stakeTooSmall`, `gameLimit`, `liveGameLimit`,
`bothSides`, `sameGameParlay`, `tooManyLegs`, `noBoostsLeft`, `allInUsed`, `bettingClosed`, `notAMember`, `noOtherSide` (the
prop is priced one way only, so it cannot be faded), `usernameTaken`, `usernameNotAllowed`.

`requestId` makes a retry safe: the same id never places two bets.

## A live bet

1. The server takes the stake and stores the bet as `pending` with the price the bettor saw.
2. It waits the league's hold (30 seconds until each league is measured), then reads a fresh price.
3. Same line and the same or a better price: `open`, at the new price. A worse price or another line: `oddsChanged`; the new terms
   are in `offer` for 30 seconds, and accepting starts a second hold of 20 seconds. Suspended: `rejected`, stake returned.
4. Later, when the play-by-play catches up, a bet placed after a scoring play that the accepted price had not yet
   reflected is `void` ("placed after the score"). Sportsbooks call this past posting.

## House limits

Weekly bankroll 1,000. Stake 25 or more. 250 per game across every bet and parlay touching it, 100 of it live. One All In a
week, exempt from the per-game limit. Three 30% boosts a week, on the first 100 chips, single bets at +200 or shorter.
Parlays 2 to 6 legs, one per game. A week counts with five settled bets and 750 chips on them in all.

An All In is still held to 100 live chips, and must be every chip left. Backing opposite sides is refused at any line, across
bets and parlays; the moneyline and the spread count as one question, and so do a player's points and points + rebounds +
assists. Payouts round down to a whole chip and stop at 1,000,000.

## Season rules

- A week with no bets is a 40% record. One with some but too few settled (under five, or under 750 chips) gets 40% or what
  its profit earned, whichever is worse, so quitting while behind gains nothing. Weeks that do not count are nobody's
  opponent.
- The 750 is measured, not guessed: without it, five 25-chip bets a week won 12.8% of simulated titles among 12 members,
  against a fair 8.3%. With it, the least a week allows wins 8% to 9%.
- Standings average the weekly win shares. Four counted weeks of the seven are needed for the playoffs, and only members who
  have played set the bracket's size, so late or empty accounts neither take nor add a seat.
- In the playoffs a week that counts beats one that does not; a tie goes to the higher seed.
- `node scripts/simulate-season.js` plays 2,000 seasons on these rules.
