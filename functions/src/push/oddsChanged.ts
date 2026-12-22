/* A held live bet has come back at other odds and waits for an answer: said at once, at any hour, for as long as the
   offer stands. The poller never waits for it. */
import {SECOND, type Server, type StoredBet} from '../server.ts';
import {forgetDevice, readDevices} from './devices.ts';
import {oddsChangedMessage} from './messages.ts';
import {isSendingStopped, sendBeside, sendTo} from './sender.ts';

/** too late to open the app and answer */
const SHORTEST_ANSWER = 5 * SECOND;

/** Call it once, by whoever made the offer. `present`: members with a live board on screen, who see it there. */
export function tellOddsChanged(server: Server, bet: StoredBet, present: ReadonlySet<string>): void {
  const {push} = server;
  // a practice bet is made after going broke: nothing calls anyone back then
  if (!push || bet.isPractice || present.has(bet.memberId)) return;
  sendBeside(push, async () => {
    const devices = await readDevices(server, bet.memberId);
    const wanted = devices.filter(({device}) => device.choices.oddsChanged);
    if (!wanted.length || (await isSendingStopped(server, push))) return;
    const left = (bet.offer?.expiresAt ?? 0) - server.now();
    if (left < SHORTEST_ANSWER) return;
    const seconds = Math.floor(left / SECOND);
    await Promise.all(
      wanted.map(async (found) => {
        const message = oddsChangedMessage(bet, seconds);
        const outcome = await sendTo(server, push, found.device, message, {ttl: seconds, urgency: 'high'});
        if (outcome === 'gone') await forgetDevice(found);
      }),
    );
  });
}
