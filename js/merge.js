/* merge.js — pure cross-device merge logic for gist sync (no DOM, node-testable).
   Records (games/decks/players) carry a per-record modified stamp `m` (set by storage.js
   writes). Merging is per-record by that stamp — NOT by whole-state updatedAt, which
   silently reverted device A's edit whenever device B had touched anything more recently.
   Tombstones: `deleted` is {games: [ids], decks: [ids]} (legacy plain array = game ids). */

/* union by id; on a collision the record with the newer `m` wins.
   Unstamped ties fall back to the preferred (first-arg) copy. */
export function mergeById(preferred, other) {
  const m = new Map();
  for (const x of other) m.set(x.id, x);
  for (const x of preferred) {
    const o = m.get(x.id);
    m.set(x.id, o && (o.m || "") > (x.m || "") ? o : x);
  }
  return [...m.values()];
}

/* normalize a state's tombstones to {games, decks} regardless of schema age */
const tombs = s => Array.isArray(s?.deleted)
  ? { games: s.deleted, decks: [] }
  : { games: s?.deleted?.games || [], decks: s?.deleted?.decks || [] };

/* `prefer` ("local"/"remote") overrides which side wins unstamped ties and settings. The first
   sync after linking a phone uses "remote": the new device's bundled starter data must not beat
   the real records just because someone touched a setting on it a minute ago. */
export function mergeStates(local, remote, prefer = null) {
  if (prefer === "remote" && isPristine(local)) return remote;
  const localNewer = prefer ? prefer === "local" : (local.updatedAt || "") >= (remote.updatedAt || "");
  const w = localNewer ? local : remote, l = localNewer ? remote : local;
  const tl = tombs(local), tr = tombs(remote);
  const deleted = {
    games: [...new Set([...tl.games, ...tr.games])],
    decks: [...new Set([...tl.decks, ...tr.decks])],
  };
  const delGames = new Set(deleted.games), delDecks = new Set(deleted.decks);
  return {
    players: mergeById(w.players || [], l.players || []),
    decks:   mergeById(w.decks   || [], l.decks   || []).filter(d => !delDecks.has(d.id)),
    games:   mergeById(w.games   || [], l.games   || []).filter(g => !delGames.has(g.id)),
    deleted,
    settings: w.settings || l.settings,
  };
}

/* a device nobody has logged anything on yet: only the bundled seed games (g1, g2, …),
   nothing stamped, nothing deleted. Its data is disposable when linking to a real one. */
export const isPristine = s => {
  const t = tombs(s);
  return !t.games.length && !t.decks.length
    && [...(s.games || []), ...(s.decks || []), ...(s.players || [])].every(x => !x.m)
    && (s.games || []).every(g => /^g\d+$/.test(g.id));
};

/* signature of what's worth syncing. Includes each record's stamp, so an *edit* made offline
   (same ids, newer `m`) is noticed and pushed on the next sync, not only adds and deletes. */
export const syncSig = s => {
  const t = tombs(s);
  const sig = xs => (xs || []).map(x => `${x.id}@${x.m || ""}`).sort();
  return JSON.stringify([
    sig(s.games), sig(s.decks), sig(s.players), s.settings?.minGames ?? null,
    t.games.slice().sort(),
    t.decks.slice().sort(),
  ]);
};
