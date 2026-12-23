# Design: Tote Board

An old race track's tote board, run as a modern sportsbook. The layout stays the one bettors know (rows of games, three
price columns, a slip at the foot); the board supplies the surfaces, the numerals and the motion.

**One rule decides what anything looks like.**

- **Flaps** carry what the book posts: prices, lines, finals, places. Black, hinged, recessed in enamel.
- **Lamps** count what is running: live scores, chips. Drawn dots, never a glow. A row of them under a live bet's status is lit
  while it would win.
- **Paper** is your bet: canary ticket stock with a perforation, a serial and a stamp.
- **Foil** is what a season earned: trophies and the season ticket, in the trophy case on Profile, with one exception.
  This season stands on top; under it each past season is one piece, the hardest thing it won.
- **The cup** is a season won: one solid gold cup on black lacquer, engraved with the season and the username, the run to
  it on its back. It is engraved on the crowning screen and then stands in the trophy case. Nothing else is solid metal.
- **The Plate** is the best playoff record outside the final: a round silver plate, scalloped, with the username struck into
  a dark well. Pressed foil, not solid like the cup. Its winner's name stands on a strip of the same silver (`.nameplate`,
  dark letters) in the tables until the next Plate is won: the only foil outside the case, and never on anyone else.
- **Plain stock** (`--color-paper-plain`) is paper that is not my bet: a longshot that came in, in the feed, with its corner torn
  off, the slips thrown at the rail, punched and torn, with one mark, and everyone else's bets once betting has closed. A slip
  face down shows its back, the same stock with its two colors changed over; mine is canary on both sides. In the
  feed never canary, also when the longshot was mine: it is what everyone sees.
  The daily card is a sheet of it too, whole: no wave, no perforation, no serial, but one cut corner and a real hole punched for
  each side I take. It holds no chips, so it is nobody's bet. Lamps stand behind it: a hole shows an unlit one, a right pick
  a lit one.
- A **face** (`Face.svelte`) is the photo a member chose to show, or their initial on a flap, square like the board. It stands beside
  a name and never in place of one.
- Everything else is plain Archivo on enamel. If a thing is none of these, it gets no material.

**Canary means yours**: a picked price, your slip and tickets, the one main action. At most two canary objects on a
screen (a list of your open tickets counts as one). Never canary for a link, a label or decoration. It also sits close
to several teams' gold, so a team mark never stands on canary.

## Tokens (`src/styles/theme.css`; components never write a raw color, curve, size or radius)

- Ground: `--color-background` (also `backgroundColor` in `app.config.ts`), `--color-surface` (sheets, bars),
  `--color-surface-raised` (buttons), `--color-surface-pressed` (`:active`), `--color-line`, `--color-scrim`.
- Text: `--color-text`, `--color-text-muted` (secondary), `--color-text-faint` (placeholders, disabled; 4.5:1 on the
  background and surface only).
- Yours: `--color-accent` (also `accentColor`), `--color-accent-strong` (pressed), `--color-on-accent`.
- Signals: `--color-success`, `--color-warm` (changed, look again), `--color-danger` (stopped). Always with a word, a
  sign or a shape, never color alone.
- Flaps: `--color-flap`, `--color-flap-top`, `--color-hinge`, `--color-seam`, `--color-shutter` (suspended).
- Lamps: `--color-lamp`, `--color-lamp-off`.
- Paper: `--color-paper`, `--color-paper-spent` (lost), `--color-paper-ink`, `--color-paper-ink-soft`,
  `--color-paper-wave`, `--color-paper-perforation`, `--color-stamp`, and the plain stock's `--color-paper-plain`,
  `--color-paper-plain-wave`, `--color-paper-plain-ink-soft`. Chips: `--color-chip-5`, `--color-chip-25`,
  `--color-chip-100`.
- Shape: `--radius-flap` for flaps, `--radius-small` to `--radius-large` for controls, `--radius-sheet`. Paper has
  punched edges, no radius. Depth: `--shadow-recess` (cut in), `--shadow-groove` (between rows), `--shadow-raised`.
- Space: `--space-1` to `--space-8`, `--page-gutter`; tap targets at least `--tap-min`.

## Type

Archivo, one variable file, at four widths: `--width-poster` (tickets), `--width-condensed` (team names),
`--width-figure` (prices and other figures), `--width-wide` (the logotype). Widths are how the voice changes; there is
no second display face. The `font` shorthand resets the width, so set `font-stretch` after it. Chivo Mono
(`--font-serial`) is only for a ticket's machine-printed serial. Figures are tabular everywhere.

Every size is in `--pt`, which grows with the iPhone's text size up to 135%: flaps, rows and bars grow with it, words
wrap, and a name or a figure with no more width is set smaller before it is cut.

Headings are sentence case at `--font-title` or `--font-headline`. No small uppercase labels above headings.

## Motion

- A flap falls under gravity (`--ease-flap`), riffles through the real prices between, lands with one bounce. A few at
  a time: when a whole board changes at once, only what is on screen turns.
- Lamps heat in 28 ms and cool in 95.
- A pick on a group parlay is printed while everyone looks: the machine says that one is coming, the paper is pulled up in three
  jerks, so the pick shows before whose it is, and only then does the flap riffle to the new price. Locked, the ticket is torn
  off and stamped, a copy for everyone on it fans out by name and goes, and mine stays with me. A tap ends it.
- Paper is printed, stamped, punched, torn. It never fades away. A stamp lands between the two figures, or on a line of its own where there
  is no room, never on a digit.
- A bet is taken as big as it is (`placedSizeOf`, by what it risks or would win). Small: the stamp, at once. More: the paper lifts to
  meet the stamp and gives under it. A parlay with something at stake prints its legs below the ticket first, one by one (they
  leave the ticket itself), and is stamped last: just over a second for six. The button works from the start. All In has its own show.
- A win is as big as it was (`winSizeOf`): a nod is over in three seconds, a payday pours chips over the ticket, and an
  event (all in, a longshot, a big parlay) turns the whole screen into the wall of flaps that all in began on, which
  posts what hit and throws the chips back. Every win can be skipped, and watched again when asked.
- The swing: a score carries my open bet across its line. On Home, My bets and the game the lamps under its status run up to the
  number, the flap turns, the lamps flash twice and stay lit, with one haptic: about a second. The other way the flap turns once and
  the lamps go out: no color flash, no haptic, no word beyond how it stands. A lead that changes hands again within two minutes
  only turns.
- The rail: a slip goes up from whoever threw it, shows its mark at the top, flutters down and stays on the ground before the
  field. It flies over the field only, never over the score, a price or a button; at most twelve at once, and the newest
  eighteen on the ground.
- A loss takes about two seconds, with no replay and nothing that invites the next bet.
- A final is a race to its line: a strip of lamps runs at the number, slows near it and stops where the game did.
- Behind a result is a wall of lamps: the stamp sends a ring through it and the winnings run up in its bulbs. For a loss
  it stays dark. My bankroll's lamps come back on with the first result and climb as each win is paid.
- More than four results waiting: the ordinary ones land on one pile in about four seconds, and at most three wins get
  their own show.
- A finished week is told on a wall of flaps, one picture a beat, and the words land after the picture. Six beats at most;
  one with nothing to say is left out. A tap never waits for the wall.
- The turnover (`Turnover.svelte`), once a week as betting closes: everyone's slips lie face down, a stack a member; the
  corners lift, and one wave turns them all. The same slips then slide into at most three pictures (the pick most people
  share, the game that splits them, the All Ins, the biggest last) and the places are dealt from last to first, mine
  always in sight. Under half a minute, on by itself; a tap goes on, Skip goes to the places. Nobody is pointed out for
  having no chips left. Until it is watched, or the table's own flaps have turned, Home shows no one else's profit.
- A win others were on (tailed or faded): after the stamp a stub comes out under the ticket and their names are punched
  through it, before anything is paid. On a loss it is one line.
- The home stretch (`Stretch.svelte`): the week's last games as a race of flaps on a track. A score paints the lanes in its
  team's color, the flaps run, then jump over whoever they pass; between scores nothing moves. It ends with the winner's flap
  in a ring of lamps.
- The biggest moment, once a season: the crowning. In the dark an engraver cuts the champion's name into the cup, the lights strike,
  and the cup turns once: about five seconds, skipped by a tap. Paper falls only for the one who won it. Until a member has
  watched it, no screen says who won.
- The clinch (`Clinch.svelte`), on the way there: my place goes up on the bracket. Getting in, the seeds post from the last to the
  first, mine shows large and falls into its slot, lamps run from it to the cup, and whom I play locks opposite: about four seconds.
  A round won is half that: only my flap moves, up its route. Flaps and lamps on the board: no dark, no 3D, no paper, so the crowning
  stays far bigger. Once, by itself, after my own results; a tap skips it, and the bracket plays it again. Home then says it in one
  line and a run of lamps. Going out has no show: that line, the lamps going out, and the Plate still to play for.
- The Plate is won after the crowning, and is smaller on purpose: a blank silver plate rings down on the counter like a
  dropped one, and a press strikes the name into it. Under three seconds, skipped by a tap; no paper, no dark, no engraver.
- The draw for a rival is two flaps turned to each other: the other one runs through real members' names, slower and slower,
  goes blank, and turns to the one that stays as both swing round and lock. Their faces turn with the names, and lamps close in from both
  ends, stop short while it is blank, and meet as it locks. Under five seconds, skipped by a tap.
- A rival's verdict drops the loser's flap a notch, where it hangs by one pin, and moves the series on. A loss is over in a
  second and a half; a win turns their profit last; one that puts me ahead brings the series forward, my figure in canary.
- The daily card's punch (`src/ui/parts/card/punch.ts`): the die comes down, the card bends around it, light flashes through and the
  chad drops, in under half a second and never in the way of the next tap. A changed mind sends the chad across to plug the
  old hole, and its seam stays to be seen.
- A card that is over is read once (`reading.svelte.ts`): a lamp behind each right hole, the run counting along in lamps. A miss
  stays dark and takes half as long; the wait before the last game is the same either way. On a clean card the lamps throw
  their light up through the holes and the stamp comes down. A tap ends it; it can be read again.
- Reduced motion: the end state, by a fade of `--duration-fast` at most.
- `--ease-out` settles, `--ease-in` leaves, `--ease-spring` pops, `--ease-sheet` and `--ease-screen` are iOS's.

## What Home says first

This is the one source of the order, and `src/model/homeOrder.ts` the one rule that follows it (`test/model-home.js` has a line for
each phase of the week). `Home.svelte` gathers the facts and draws the parts; no part decides its own place.

1. **What waits to be watched**, one thing at a time, each once the one before is seen: results, then what the playoffs did to me, then a
   crowning, or the Plate's winner, then my rival (last week's verdict, this week's draw), then last week's recap. My rival keeps that
   place until Home is left. The Home Screen guide never opens over any of it.
2. **The week's clock**, and under it what the hour is about: everyone's bets, face down, once betting has closed, then the way to the
   home stretch.
3. **Whom I play, my bets, what is on today and my place**, in the order the phase asks for:

| Phase                 | From the top                                                                        |
| --------------------- | ----------------------------------------------------------------------------------- |
| Quiet, betting open   | rival, my bets (or the way to the odds), today, my place                            |
| A bet of mine is live | my bets, rival, today, my place; in the playoffs my match stays above the bets      |
| Betting closed        | rival or match, my place, my bets, today                                            |
| Out of chips          | that, and when the next chips come; today, the one thing left to play; rival, place |
| Out of the bracket    | as in the season, with the Plate as my place, and no bet asked for                  |
| Alone                 | the way to the odds, an invite, today                                               |

4. **What can wait**: what the week needs to count, the boosted game, an invite while few are in, the news.

- All of 3 fits the first screen of a base iPhone on an ordinary day. So each part is a line or two: two tickets at most, live
  ones without what their score already says, with "All 5, 3 live" beside their heading; the rival is two flaps and one line; my place is one line.
- **Today** is one compact row each: the daily card, then the newest open group parlay, for whoever can still bet.
- "See the odds" is canary only for someone still in it with no bet this week and nothing waiting. With the week's bets settled it
  is a plain button beside "Nothing riding right now".
- One rule for everyone else's week (`areEveryonesProfitsOut`): until the slips, or the table's flaps, have turned over, my rival's profit,
  my opponent's and any place that depends on them stay as they were before betting closed.
- A newcomer is told one thing at a time: the first bet, then with it what makes a week count, and a rival with the first draw, whose
  board says "The higher profit takes the week". What each part is for stands in the part itself; nothing pops up to explain it.
- Whether my bets lead is decided as Home opens and kept: nothing changes places under a finger.

## What Odds opens on

Featured, until a league is chosen (then that one): what is left to use this week in one plain line, the boosted game, then up to
five games nearest to even in the next two days, in the order they start (`src/model/featured.ts`). Only games not started:
a live price would reorder the rows under a thumb. The rows are the board's own, with their league and day; no banner, no card. The way to the daily card stands under them;
a group parlay being built is one row above them.

## The feed

A story, not a log (`src/model/feedStories.ts`): what belongs together is told once, several people on one pick, all the news of one
bet, people who joined one after the other. Five weights:

- A longshot that came in is a torn ticket; the corner comes off once, as it is first seen.
- A shared bet has its pick in ticket type, the reason if there is one, and Tail.
- A bad beat stands in a well of its own, in the same words and size as any line, with respect first among the reactions. It never moves.
- An All In and an empty bankroll are plain lines.
- A place taken and someone new are one quiet line, with nothing to tap but the person.

Reactions name who gave them, me first. Mine lands like a stamp before the server has answered; refused, it comes off and says why.
How often someone was tailed is a count on their page. It is never a rank, a label or a reason to tail them.

## Sheets, errors, waiting

- **Sheets** are for a detail or a short choice, on `--color-surface` with no material of their own: a flap, lamp or
  ticket inside one still means what it means outside. One main action, at the foot, named by what it does ("Place 100
  chips"). The bet slip is a screen, not a sheet: it holds a 3D scene, and the stage rests under an open sheet.
- **Errors** are said where they happened, in the interface's words, with what to do next: `.problem` (warm) when the
  person can fix it here ("This line is closed", with Remove pick beside it), `.problem.blocking` (danger) when it is stopped.
  Never a toast, never a stamp: stamps are results.
- **A price that moved** flips on its flap and shows a direction mark; the slip repeats old and new price in words. Once
  the bet is placed its ticket keeps the numbers it was taken at.
- **Odds changed** always offers the same two buttons, Decline and "Accept -118", with the new "to win" above them.
- **A held live bet** is not a ticket yet: an open dashed frame, never paper, and always the words "Held, not placed yet"
  (`HeldBet.svelte`).
- **A same game parlay** holds its two picks in a bracket, on the ticket and in the picks sheet, with one line on why it pays less.
  On the dock its price is a flap that turns up as the second pick joins: the book posts one price for the pair. Two picks that
  can't share a ticket stay single bets, and the slip says why and what to swap.
- **A group parlay** is a length of plain stock on the machine that prints it (`GroupTicket.svelte`): the picks rise out of the slot, a
  perforation between each two, the lines still open wait under it, and the combined price is a flap on the machine's front. It
  turns canary for me, from the foot up, once I have bet it. "2 of 4 have it" is said as a count: never who has not, and never as a request.
- **Suspended** is a shutter over the flap with a padlock: the number is gone, because it is not on offer.
  Live prices the server has stopped reading are suspended too: the slip says it is waiting for them.
- **Offline** is one line under the header with the time of the last prices; prices stay readable and are not bettable.
- **Notifications** are offered in one quiet line under a placed ticket, once on a device, and never while results, a
  crowning or a recap wait. We say what they are before the phone asks (`NotificationsSheet.svelte`). They never say how a
  bet went, never ask for a bet, and make no sound. One that came too late says so in a line on its tab.
- **Loading** is blank flaps in place (`Flap.svelte` with no price), never a spinner over the board.
- **Empty** says why in one sentence and offers the next step only when there is one (`EmptyState.svelte`).

## Honesty

- The chips are the bet slip's largest thing on every phone. A short screen gives them the ticket's height: its names stand
  beside its figures, and the machine's line goes (`Ticket.svelte`, `@container tight`).
- Chips worth 5, 25 and 100 draw the stake; the exact number is always written out beside them.
- Profit is one number everywhere: chips riding on an open bet are neither won nor lost (`profitAsItStands`). A bankroll
  shows in the bar and on a member's page; tables, places and matches go by profit.
- The home stretch, and only it, also says what the profit would be if the games ended now. It stays apart from what is settled:
  the rail runs to the settled profit, lit lamps from there are what open bets would add, dark rings what they would take,
  and the number under each profit says "live". A play only asked about is headed "What if".
- Progress to a counted week is one sentence, what is still missing, over both conditions with their real numbers. Only on Home; the
  rule, and what a week is worth without it, are a tap away (`ScoringSheet.svelte`). Once it can't count any more, one line says so.
- A hidden bankroll is a blank flap, never a guess or a blurred number.
- Results not seen yet leave my own lamps dark, won or lost alike, and the way to them (`ResultsLink.svelte`) stands where
  they would show: a game's bets, a ticket, the season's table, the bracket. The bet slip still says the true amount.
- Real team logos sit in a shield holder (`TeamShield.svelte`); without one, the abbreviation in the team's colors.

## Words and numbers

- One name for one thing, a real sportsbook's where there is one. Each term is explained in a line in the Betting terms
  sheet (`TermsSheet.svelte`), opened from the odds board and Settings; a pick also says what it needs, "Eagles must win by
  5 or more." (`pickInWords`).
- A bet's line keeps every number in its place: the odds beside the pick, the money on the right, "150 to win 132", and once it is settled the profit, "+132, paid 282"
  (`TicketLine.svelte`).
- A limit is said before it is hit, and what is at risk before it is bet.

## Pictures to share

A won ticket, a week or a trophy as a portrait PNG (`src/ui/parts/share/sharePicture.ts`), in the same materials and type.
It carries the sharer's username and their own results, nobody else's; a lost bet has none. `SharePictureButton` sends it
to the share sheet, or saves it.

## Limits

- Canary is loud. The two-object ceiling is what keeps it meaningful.
- Lamp digits read worse than type below 18 px tall: scores and bankroll only, always with a text label.
- The 3D scenes have been measured only in a software renderer. 60 fps on a phone is unproven, which is why they step
  down in quality on a measured frame time.

## Shared components

`src/styles/components.css`: `.button` (`.primary`, `.danger`), `.group`, `.groupRow`, `.groupLabel`, `.field`,
`.problem`; `.barButton` (`src/kit/styles/kit.css`). Parts, one line each, are listed in `src/ui/parts/README.md`.
