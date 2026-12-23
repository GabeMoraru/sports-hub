// An in-memory stand-in for the app's data backend (src/kit/backend/backend.ts DataBackend), set as
// window.dataStandIn before the app starts. Use: page.addInitScript(fakeData, seed).
// seed: uid = signed in (null: signed out), docs = {path: data}, values = {path: realtime value}.
// In the page: standIn.set(path, data) changes a document, standIn.setValue(path, value) a realtime value, standIn.calls lists callable requests,
// standIn.present lists the realtime paths held, standIn.written the realtime values set (standIn.refusesValues = true: refused), sessionStorage 'standInOffline' = '1' makes the next launch hear
// nothing back. standIn.fromCache = true: documents come from this device's copy (seed.fromCache: from the start), and
// standIn.tellAgain() says everything once more. standIn.fail(path, code) ends every watch of a path with an error;
// standIn.watching(path) counts the ones running. seed.clockOffset: the server's clock less the phone's, in ms.
// standIn.answers[name] = (input) => result, or {throw: {...error fields}}, answers a callable; a promise
// answers when it settles.
export default function fakeData(seed = {}) {
  const docs = structuredClone(seed.docs ?? {});
  const watchers = new Set();
  const silent = () => sessionStorage.getItem('standInOffline') === '1';
  const later = (run) => setTimeout(run, 5);
  const listen = (path, tell, fail) => {
    const watcher = () => !silent() && watchers.has(watcher) && tell();
    Object.assign(watcher, {path, fail});
    watchers.add(watcher);
    later(watcher);
    return () => watchers.delete(watcher);
  };
  const calls = [];
  const present = new Set();
  const written = [];
  const answers = {};
  const values = structuredClone(seed.values ?? {});
  window.standIn = {
    fromCache: !!seed.fromCache,
    tellAgain: () => watchers.forEach((watcher) => later(watcher)),
    watching: (path) => [...watchers].filter((watcher) => watcher.path === path).length,
    fail(path, code) {
      for (const watcher of [...watchers].filter((one) => one.path === path)) {
        watchers.delete(watcher);
        watcher.fail(Object.assign(new Error(code), {code}));
      }
    },
    setValue(path, value) {
      values[path] = value;
      watchers.forEach((watcher) => later(watcher));
    },
    calls,
    present,
    written,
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
    watchDocument: (path, next, fail) =>
      listen(path, () => next(structuredClone(docs[path] ?? null), window.standIn.fromCache), fail),
    watchQuery(collectionPath, {where = [], orderBy, limit}, next, fail) {
      return listen(
        collectionPath,
        () => {
          let found = Object.entries(docs)
            .filter(([path]) => path.slice(0, path.lastIndexOf('/')) === collectionPath)
            .map(([path, data]) => ({id: path.split('/').pop(), data: structuredClone(data)}))
            .filter(({data}) => where.every(([field, , value]) => data[field] === value));
          if (orderBy) {
            const [field, direction] = orderBy;
            found.sort((a, b) => (a.data[field] - b.data[field]) * (direction === 'desc' ? -1 : 1));
          }
          next(found.slice(0, limit ?? found.length), window.standIn.fromCache);
        },
        fail,
      );
    },
    async call(name, input) {
      calls.push({name, input});
      const answer = answers[name]?.(input);
      if (answer?.throw) throw Object.assign(new Error(name), answer.throw);
      return answer;
    },
    watchValue: (path, next, fail) => listen(path, () => next(structuredClone(values[path] ?? null)), fail),
    watchClock(next) {
      later(() => next(seed.clockOffset ?? 0));
      return () => {};
    },
    setWhileConnected(path) {
      present.add(path);
      return () => present.delete(path);
    },
    async setValue(path, value) {
      written.push({path, value});
      if (window.standIn.refusesValues)
        throw Object.assign(new Error('PERMISSION_DENIED'), {code: 'PERMISSION_DENIED'});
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
