// The chips of everyone in the emulators' newest week, three ways: the bankroll kept, the ledger added up, and a sum by
// hand from what each bet says (not with the server's code). They must agree at any moment.

const plainValue = (value) =>
  value.mapValue
    ? plainFields(value.mapValue.fields)
    : value.arrayValue
      ? (value.arrayValue.values ?? []).map(plainValue)
      : value.integerValue !== undefined
        ? Number(value.integerValue)
        : (value.doubleValue ?? value.stringValue ?? value.booleanValue ?? null);
const plainFields = (fields = {}) =>
  Object.fromEntries(Object.entries(fields).map(([name, value]) => [name, plainValue(value)]));

/** `owner` is the emulator's word for an administrator */
async function readCollection(firestoreHost, path) {
  const address = `http://${firestoreHost}/v1/projects/demo-sports-hub/databases/(default)/documents/${path}`;
  const documents = [];
  let pageToken = '';
  do {
    const response = await fetch(`${address}?pageSize=300&pageToken=${pageToken}`, {
      headers: {authorization: 'Bearer owner'},
    });
    if (!response.ok) throw new Error(`Reading ${path}: ${response.status}`);
    const page = await response.json();
    documents.push(...(page.documents ?? []).map(({fields}) => plainFields(fields)));
    pageToken = page.nextPageToken ?? '';
  } while (pageToken);
  return documents;
}

const paidOn = (price) => (price > 0 ? price / 100 : 100 / -price);
/** what a bet has done to its bettor's chips */
function chipsMoved({status, stake, boostPercent, isPractice, legs}) {
  if (isPractice || ['push', 'void', 'rejected'].includes(status)) return 0;
  if (status !== 'won') return -stake;
  const decimal = legs.filter(({result}) => result === 'won').reduce((all, {price}) => all * (1 + paidOn(price)), 1);
  return Math.floor((decimal - 1) * (stake + (Math.min(stake, 100) * boostPercent) / 100) + 1e-7);
}

const sum = (numbers) => numbers.reduce((total, one) => total + one, 0);

/** one line a member, and whether every one of them is right */
export async function auditChips(firestoreHost) {
  const read = (path) => readCollection(firestoreHost, path);
  const [members, weeks, ledger, bets] = await Promise.all(['members', 'weeks', 'ledger', 'bets'].map(read));
  const week = weeks.toSorted((a, b) => b.opensAt - a.opensAt)[0];
  if (!week) return {isRight: true, lines: ['no week is open yet']};
  const bankrolls = await read(`weeks/${week.id}/bankrolls`);
  let isRight = true;
  const lines = members.map(({id, username}) => {
    const isOwn = ({memberId, weekId}) => memberId === id && weekId === week.id;
    const kept = bankrolls.find(({memberId}) => memberId === id)?.chips;
    const inLedger = sum(ledger.filter(isOwn).map(({chips}) => chips));
    const own = bets.filter(isOwn);
    const byHand = 1000 + sum(own.map(chipsMoved));
    const isSame = kept === inLedger && kept === byHand;
    isRight &&= isSame;
    const statuses = Object.entries(Object.groupBy(own, ({status}) => status)).map(
      ([name, some]) => `${some.length} ${name}`,
    );
    return `${isSame ? 'right' : 'WRONG'}  ${username}: ${kept} kept, ${inLedger} ledger, ${byHand} by hand; ${statuses.join(', ') || 'no bets'}`;
  });
  return {isRight, lines: [`${week.id}, ${week.status}`, ...lines]};
}
