# Shared parts

One line each; the comment at the top of a file has its props. Screens import these, never copy them. What the three
materials mean is in DESIGN.md.

**Flaps: what the book posts**

- `Flap`: a price you can bet, with its picked, moved and suspended states.
- `FlapPair`: both sides of a market, wired to the bet slip, under one shutter when suspended.
- `StatusFlap`: how my open live bet stands, over a row of lamps; it marks the moment a score carries it across its line.
- `FlapCard`: one flap that isn't a control: a final score, a rank, a username, a hidden number (blank), the dock's price of a same game parlay.
- `Shutter`: the slats and lock over anything not on offer.
- `flapFaces.ts`: what a selection reads on a flap, and the prices between two prices.

**Lamps: what is being counted**

- `LampDigits`: a score or chips; `countFrom` runs it up.
- `Bankroll`: my chips, for a screen's bar; dark while results wait to be seen, and then the way to them.
- `LampCounts`: counts as rows of lamps with their numbers: settled bets of five, boosts left.
- `PropCount`: a prop's player against the bet's number, "18 of 24.5 points"; also as plain type, on paper.

**Paper: your bet**

- `Ticket`: a bet as a full ticket: draft, open, won, lost, push, void (`TicketStamp`). With `words`, the bet slip's short
  one. Inside a container named `tight` it is printed shorter on a short screen.
- `PlacedTicket`: the bet slip's, and the moment the book takes it: as big as the bet, a parlay's legs printed below.
- `TicketDetail`: the line under a ticket's pick; a same game parlay's two picks in a bracket.
- `TicketRow`: a bet in a list.
- `TicketLine`: the line both of them and the bigger tickets start with: pick, odds, money, each in its place.
- `HeldBet`: a live bet not placed yet, and its answer; an open frame, not paper. `heldBets.ts` says which state it is in.
- `unfold.ts`: an attachment for a ticket whose words change its length: the paper runs out or back in one motion.
- `Paper`: the bare ticket stock, to print something else on; `plain` for somebody else's.
- `followWords.ts`: "Tailing moose" on a ticket, a bet as a list prints it (`rowPrintOf`), and how my tails of someone went.
- `ticketPrint.ts`: turns a bet into what a ticket says (`printOfBet`).
- `ChipStacks`: chips as 100s, 25s and 5s, seen from the side (`chipStacksFor`).

**The way in** (`welcome/`, only for the welcome screen)

- `LetterBoard`: the big board, sixteen letter flaps to a row, on one canvas (`letterBoard.ts`).
- `BrandFlap`: the icon's flap, as the launch screen shows it.

**Everything else**

- `Face`: a member's photo, or their initial on a flap, in three sizes. `names.ts` says "You and 2 others".
- `FollowLink`: whose pick a bet follows, and the way to them. `ReasonBadge`: why someone likes the pick they shared.
- `invite/`: `InviteFriends`, Home's board with flaps held for the next friend; `InviteResult`, what came of a tap;
  `inviteWords.ts`, what a season of one, two or three is like.
- `notifications/KnowResults`: the one line after a bet that offers notifications.
- `TabScreen`: a tab's screen: title, bankroll, offline line, and the line of a notification that came too late; a swipe turns to the section beside (`sections`), never to another tab. Pushed screens use the kit's `Screen` with `onback`.
- `TabBar`, `SlipDock`: the foot, mounted once by `src/App.svelte`.
- `TeamShield`: a team's logo or abbreviation.
- `figures.ts`: how a profit, a place, a record and a count are written.
- `ticker.svelte.ts`: the time, for what counts down.
- `Switch`: a setting that is on or off, with what on means.
- `TabStrip`: tabs inside a screen (leagues, open and settled); `tabPanel()` marks what the open one shows, `turnIn` brings it in from its side,
  `sectionsBeside()` gives `Screen` what a swipe turns to. It stands in a `.pinnedHead`, so a swipe always shows where it leads.
- `reprint.ts`: an attachment for text that changes on a tap (every change must animate).
- `ResultsLink`: the way to results not seen yet; `ResultsFirst`: that, in place of a whole table they would give away.
- `textScale.ts`: how much larger than usual type is, for a layout worked out in pixels.
- `SectionHeading`, `EmptyState`, `ErrorState`, `OfflineLine`, `Icon`.
- `BoardGame`: one game on the odds board, its two teams and their prices; with its league and day on Featured.
- `StakeLane`: the bet slip's 3D counter as a slider for the stake; flat chips without WebGL.

**`table/`: the standings and the bracket.** `TableRows` is the board both tables share (rows travel, mine stays in sight);
`BracketTree` and `MatchPlate` draw the bracket; `bracketWords.ts` names its rounds.

**`crowning/`: the end of a season, and the rounds on the way.** `CrownWaiting` says that there is a champion, never who; it
leads to the screen `Crowning.svelte`, whose cup is `src/ui/scenes/crowning.ts`, with `CrownStory` under it and `FlatCup` where
there is no WebGL. `ChampionWords` stands over a decided bracket. `RoundBeat` tells a member once, on Home, that they made the
playoffs, won a round or went out. Before the first two, `showClinchFirst.ts` leads to the screen `Clinch.svelte`, where
`ClinchShow` plays it on the bracket (`clinchMoments.ts` is its timing); `beatWords.ts` holds the words of both. `crownWords.ts` holds the sentences. The champion takes the cup to the trophy case
(`mine/handedOver.ts`, `CupArriving`), which keeps it as the same solid cup (`src/ui/scenes/caseCup.ts`).

**`plate/`: the Plate, for everyone but the two finalists.** `PlateBoard` is Home for someone out of the bracket, `PlateLink`
stands beside the bracket's card on Standings, and `PlateTable` is the screen `Plate.svelte`. `PlateWaiting` says that it is won,
never by whom; it leads to the screen `PlateWon.svelte`, whose scene is `src/ui/scenes/plateSpin.ts`, with `PlateStory` under it
and `FlatPlate` where there is no WebGL. `plateWords.ts` holds the sentences.

**`group/`: the group parlay.** `GroupCards` is the way in from Home and Odds, `AddToGroup` the one from a pick on the slip; the screen
is `GroupParlay.svelte`. `GroupTicket` is the ticket on its machine and plays what changes (`groupMoves.ts` has the moves), `GroupStub` its last line with
the stamp. `groupWords.ts` holds the sentences.

**`card/`: the daily card.** `CardLink` is the way in from Home and Odds; the screen is `DailyCard.svelte`. `RaceCard` is one day's
card, `CardGameRow` a game on it, `PunchSpot` a place to punch, which `punch.ts` moves; `Takers` says who took what once the game
has started. `reading.svelte.ts` is the timing of a card being read, `shine.ts` a clean card's moment. `RunBoard` counts my run,
`CardTable` is the week's table, `RunLamps` a run of five or more beside a name, `MemberCard` a member's runs on their page.
`cardWords.ts` holds the sentences.

**`rail/`: who else is watching a live game now.** `Rail` stands under the arena with their names and four slips to throw; what is
thrown flies in `src/ui/scenes/railSlips.ts`. `railWords.ts` says it to a screen reader, one sentence every few seconds.

**`share/`: a picture for the group chat.** `SharePictureButton` takes a `subject` (a won ticket, a week, a trophy);
`sharePicture.ts` draws it and `ticketArt.ts` its ticket, both loaded once the button shows.

**One screen's own**

- `stretch/`: the home stretch. `show.svelte.ts` decides what is on stage and when, `stretchWords.ts` says it, `Field` lies
  over the 3D track (`src/ui/scenes/stretch.ts`) for taps and VoiceOver; `StretchLink` is the way in.
- `turnover/`: everyone's bets turning over. `TurnoverGate` lets my own results go first, `TurnoverShow` plays the beats, `turnoverWords.ts` says them, `pictures.ts` says
  what is on each slip and `arrange.ts` where it lies, `timing.ts` when; `StillTurnover` is the version to read. The table is
  `src/ui/scenes/turnover.ts`: `slipPrints.ts` prints the slips, `slipSheets.ts` bends them, `turnoverChips.ts` drops the chips.
- `rival/`: my rival of the week on Home. `RivalOfTheWeek` decides which: `RivalStage` plays last week's verdict and this
  week's draw, once each (`rivalMoments.ts` is their timing, `DrawLamps` the strip under the draw), `RivalBoard` is the two of us the rest of the time.
  `rivalWords.ts` holds the sentences. `RivalMeetings`, on a member's page: the weeks they were my rival.
- `home/`: `WaitingSlips`, a pile face down that leads to my results or everyone's bets; the week's clock (`ClockFlaps` is its flaps, on Standings too), the line for someone who joined late (`joiningWords.ts`, on the welcome screen too), my place in one line (`PlaceLine`, for the Plate too), two of my tickets with live scores, the feed (`Feed` loads `FeedList`; a `FeedStory` is one story at its weight, with `Reactions` at its foot and
  a `WinningTicket` for a longshot).
- `mine/`: also the head of a member's page (`MemberHead`) and how I did on their picks (`FollowTally`).
- `recap/`: the finished week on a wall of flaps. `flapGrid.ts` paints on a grid of flaps, `beatPictures.ts` draws each
  beat's pictures, `StillWall` shows the last of them without WebGL or motion. The wall is `src/ui/scenes/recapWall.ts`.
- `results/`: the reveal. `revealMoments.ts` is its timing, `lampWall.ts` the wall of bulbs a win lights up,
  `PunchedStub.svelte` the names of whoever tailed or faded a win (`punchedNames.ts`, `companyWords.ts`), `LineRun.svelte` the strip of lamps at the line, `PayoutCounter.svelte` the counter the chips land on
  (`scenes/payout.ts`), `run.svelte.ts` a long queue dealt as one pile.
