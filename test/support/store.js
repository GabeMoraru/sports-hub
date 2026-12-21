// An in-memory stand-in for the app's data backend (src/kit/backend/backend.ts DataBackend), set as
// window.dataStandIn before the app starts. Use: page.addInitScript(fakeData, seed).
// seed: uid = signed in (null: signed out), docs = {path: data}, values = {path: realtime value}.
// In the page: standIn.set(path, data) changes a document, standIn.setValue(path, value) a realtime value, standIn.calls lists callable requests,
// standIn.present lists the realtime paths held, sessionStorage 'standInOffline' = '1' makes the next launch hear
// nothing back. standIn.answers[name] = (input) => result, or {throw: {...error fields}}, answers a callable.
export default function fakeData(seed = {}) {
  const docs = structuredClone(seed.docs ?? {});
  const watchers = new Set();
  const silent = () => sessionStorage.getItem('standInOffline') === '1';
  const later = (run) => setTimeout(run, 5);
  const listen = (tell) => {
    const watcher = () => !silent() && tell();
    watchers.add(watcher);
    later(watcher);
    return () => watchers.delete(watcher);
  };
  const calls = [];
  const present = new Set();
  const answers = {};
  const values = structuredClone(seed.values ?? {});
  window.standIn = {
    setValue(path, value) {
      values[path] = value;
      watchers.forEach((watcher) => later(watcher));
    },
    calls,
    present,
    answers,
    set(path, data) {
      if (data === null) delete docs[path];
      else docs[path] = data;
      watchers.forEach((watcher) => later(watcher));
    },
  };
  window.dataStandIn = {
    onUserChanged(callback) {
      later(() => callback(seed.uid ? {uid: seed.uid, displayName: '', photoUrl: ''} : null));
      return () => {};
    },
    watchDocument: (path, next) => listen(() => next(structuredClone(docs[path] ?? null), false)),
    watchQuery(collectionPath, {where = [], orderBy, limit}, next) {
      return listen(() => {
        let found = Object.entries(docs)
          .filter(([path]) => path.slice(0, path.lastIndexOf('/')) === collectionPath)
          .map(([path, data]) => ({id: path.split('/').pop(), data: structuredClone(data)}))
          .filter(({data}) => where.every(([field, , value]) => data[field] === value));
        if (orderBy) {
          const [field, direction] = orderBy;
          found.sort((a, b) => (a.data[field] - b.data[field]) * (direction === 'desc' ? -1 : 1));
        }
        next(found.slice(0, limit ?? found.length), false);
      });
    },
    async call(name, input) {
      calls.push({name, input});
      const answer = answers[name]?.(input);
      if (answer?.throw) throw Object.assign(new Error(name), answer.throw);
      return answer;
    },
    watchValue: (path, next) => listen(() => next(structuredClone(values[path] ?? null))),
    setWhileConnected(path) {
      present.add(path);
      return () => present.delete(path);
    },
  };
}

const HOUR = 3_600_000;
/** a small hub: me, one other member, one NFL game with its moneyline */
export function smallHub(now = Date.now(), uid = 'u1') {
  const team = (abbreviation, name) => ({
    id: abbreviation,
    abbreviation,
    name,
    color: '#000000',
    alternateColor: '#ffffff',
    logoUrl: '',
  });
  const member = (id, username) => ({id, username, photoUrl: '', tier: 'bronze', joinedAt: now - 99 * HOUR});
  const moneyline = {
    id: '401:moneyline',
    gameId: '401',
    kind: 'moneyline',
    phase: 'pregame',
    status: 'open',
    selections: [
      {id: '401:moneyline:away', side: 'away', line: null, price: 120},
      {id: '401:moneyline:home', side: 'home', line: null, price: -140},
    ],
    prop: null,
    checkedAt: now,
    movedAt: now,
  };
  const game = {
    id: '401',
    league: 'nfl',
    startsAt: now + 5 * HOUR,
    state: 'scheduled',
    home: team('KC', 'Chiefs'),
    away: team('BUF', 'Bills'),
    homeScore: null,
    awayScore: null,
    clockLabel: '',
  };
  const week = {
    id: 's-w1',
    seasonId: 's',
    number: 1,
    stage: 'regular',
    opensAt: now - 24 * HOUR,
    bettingClosesAt: now + 48 * HOUR,
    finalizesAt: now + 72 * HOUR,
    boostedGameId: null,
    status: 'open',
  };
  return {
    uid,
    docs: {
      ['members/' + uid]: member(uid, 'Tester'),
      'members/u2': member('u2', 'Rival'),
      'weeks/s-w1': week,
      ['weeks/s-w1/bankrolls/' + uid]: {chips: 800},
      'boards/nfl': {games: [game], markets: [moneyline]},
      'games/401': game,
      'seasons/s': {standings: [], headToHead: [], bracket: []},
    },
  };
}
