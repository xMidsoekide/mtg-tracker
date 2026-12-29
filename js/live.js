/* live.js — who is out, who won, and who tied in a running live game (pure, node-testable).
   Each participant may carry `outAt`, a number that only orders eliminations: higher = lasted
   longer, equal = went out at the same moment, absent = still standing. Everything else
   (is it over, places, ties) is derived from that. Functions mutate the game they're given;
   app.js persists it. `undo` holds earlier outAt snapshots. */

const lasted = p => p.outAt || Infinity;
const nextAt = g => Math.max(0, ...g.participants.map(p => p.outAt || 0)) + 1;
const remember = g => (g.undo ??= []).push(g.participants.map(p => [p.uid, p.outAt || null]));

export const standing = g => g.participants.filter(p => !p.outAt);
export const isOver = g => g.participants.length > 1 && standing(g).length <= 1;

export function markOut(g, uid) {
  const p = standing(g).find(x => x.uid === uid); if (!p) return;
  remember(g); p.outAt = nextAt(g);
}
/* one player ends the game: everyone else still standing goes out together */
export function markWon(g, uid) {
  if (!standing(g).some(p => p.uid === uid)) return;
  remember(g);
  const at = nextAt(g);
  for (const p of standing(g)) if (p.uid !== uid) p.outAt = at;
}
/* no winner (all die at once, or the night ends): everyone still standing shares first */
export function markDraw(g) {
  remember(g);
  const at = nextAt(g);
  for (const p of standing(g)) p.outAt = at;
}
export function undo(g) {
  const prev = new Map(g.undo?.pop() || []);
  for (const p of g.participants) { if (prev.get(p.uid)) p.outAt = prev.get(p.uid); else delete p.outAt; }
}

/* eliminations are tapped one by one. When the latest was a single player, they may have died
   together with the one(s) before: {p, prev: [players]}, else null. */
export function sameTimeOffer(g) {
  const ats = [...new Set(g.participants.map(p => p.outAt).filter(Boolean))].sort((a, b) => b - a);
  const latest = g.participants.filter(p => p.outAt === ats[0]);
  return ats.length > 1 && latest.length === 1 ? { p: latest[0], prev: g.participants.filter(p => p.outAt === ats[1]) } : null;
}
export function markSameTime(g) {
  const o = sameTimeOffer(g); if (!o) return;
  remember(g); o.p.outAt = o.prev[0].outAt;
}

/* ---- the clock ---- */
/* reopening setup to fix a deck keeps the clock running. A pod that was only laid out, or that
   was started hours ago with nobody out since, is a new game: its old start time means nothing. */
export const isResumable = (g, now = Date.now()) =>
  !!g.startedAt && g.participants.some(p => p.turn) && now - Date.parse(g.startedAt) < 3 * 36e5;

export function begin(g, today, now = Date.now()) {
  if (!isResumable(g, now)) {
    g.startedAt = new Date(now).toISOString();
    if (g.autoDate && g.date === g.autoDate) g.date = g.autoDate = today;   // pod laid out on an earlier day; a hand-picked date stays
  }
  g.participants.forEach((p, i) => { p.turn = i + 1; });   // the list order is the turn order
  g.status = "playing";
}
const localDay = d => [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(n => String(n).padStart(2, "0")).join("-");
/* correct the start by hand ("HH:MM", local time): the most recent moment it was that late */
export function setStart(g, hhmm, now = Date.now()) {
  const m = /^(\d\d):(\d\d)/.exec(hhmm || ""); if (!m) return;
  const ref = g.endedAt ? Date.parse(g.endedAt) : now, d = new Date(ref);
  d.setHours(+m[1], +m[2], 0, 0);
  if (d.getTime() > ref) d.setDate(d.getDate() - 1);       // 23:30, corrected after midnight
  // the game's date followed the old start (nobody picked another one) → it follows the new one
  if (g.startedAt && g.date === localDay(new Date(g.startedAt))) g.date = localDay(d);
  g.startedAt = d.toISOString();
}
/* game length in minutes, or null when it isn't believable (left open, or saved right away) */
export function minutes(g) {
  const min = Math.round((Date.parse(g.endedAt) - Date.parse(g.startedAt)) / 6e4);
  return min >= 10 && min <= 480 ? min : null;
}

/* finishing order: [{p, place, tied}], winner first. Two tied after 1st are both 2nd and the
   next player is 4th. */
export const result = g => g.participants.slice()
  .sort((a, b) => lasted(a) === lasted(b) ? (a.turn || 0) - (b.turn || 0) : lasted(b) - lasted(a))
  .map(p => ({ p, place: 1 + g.participants.filter(x => lasted(x) > lasted(p)).length,
    tied: g.participants.filter(x => lasted(x) === lasted(p)).length > 1 }));

/* 1 = first one out */
export const outRank = (g, p) => 1 + new Set(g.participants.map(x => x.outAt).filter(at => at && at < p.outAt)).size;

/* a game left open on the old "Finishing order" screen (up to v23): its rows were the result,
   ties marked by a shared tieUid */
export function upgrade(g) {
  if (g.status !== "finish") return g;
  const n = g.participants.length;
  g.participants.forEach((p, i) => {
    const prev = g.participants[i - 1];
    p._start = i && p.tieUid && p.tieUid === prev.tieUid ? prev._start : i;
  });
  const firstTied = g.participants[1]?._start === 0;
  for (const p of g.participants) {
    if (p._start || firstTied) p.outAt = n - p._start; else delete p.outAt;
    delete p._start; delete p.tieUid;
  }
  g.participants.sort((a, b) => a.turn - b.turn);
  g.status = "playing"; g.undo = [];
  return g;
}
