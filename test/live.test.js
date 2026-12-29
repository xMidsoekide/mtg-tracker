import { test } from "node:test";
import assert from "node:assert/strict";
import * as L from "../js/live.js";

const pod = (n = 4) => ({ participants: Array.from({ length: n }, (_, i) => ({ uid: "abcde"[i], turn: i + 1 })) });
const places = g => Object.fromEntries(L.result(g).map(r => [r.p.uid, (r.tied ? "T" : "") + r.place]));

test("one by one: game is over when one player is left", () => {
  const g = pod();
  L.markOut(g, "b"); L.markOut(g, "a"); assert.ok(!L.isOver(g));
  L.markOut(g, "d"); assert.ok(L.isOver(g));
  assert.deepEqual(places(g), { c: "1", d: "2", a: "3", b: "4" });
  assert.deepEqual([L.outRank(g, g.participants[1]), L.outRank(g, g.participants[3])], [1, 3]);
});

test("two die together", () => {
  const g = pod();
  L.markOut(g, "a"); assert.equal(L.sameTimeOffer(g), null);
  L.markOut(g, "b"); L.markSameTime(g);
  L.markOut(g, "c");
  assert.deepEqual(places(g), { d: "1", c: "2", a: "T3", b: "T3" });
  L.markSameTime(g);                                  // c joins them: a three-way tie
  assert.deepEqual(places(g), { d: "1", a: "T2", b: "T2", c: "T2" });
});

test("a combo win beats everyone still standing at once", () => {
  const g = pod();
  L.markOut(g, "a"); L.markWon(g, "c");
  assert.ok(L.isOver(g));
  assert.deepEqual(places(g), { c: "1", b: "T2", d: "T2", a: "4" });
});

test("draw: whoever is still standing shares first", () => {
  const g = pod();
  L.markOut(g, "a"); L.markDraw(g);
  assert.ok(L.isOver(g));
  assert.deepEqual(places(g), { b: "T1", c: "T1", d: "T1", a: "4" });
});

test("undo steps back through every kind of tap", () => {
  const g = pod();
  L.markOut(g, "a"); L.markOut(g, "b"); L.markSameTime(g); L.markWon(g, "c");
  L.undo(g); assert.equal(L.standing(g).length, 2);
  L.undo(g); assert.ok(L.sameTimeOffer(g));
  L.undo(g); L.undo(g); assert.equal(L.standing(g).length, 4);
  L.undo(g); assert.equal(L.standing(g).length, 4);   // nothing left to undo
});

test("a game left open on the old finishing screen keeps its result", () => {
  const old = ties => ({ status: "finish", participants: [["c", 3], ["a", 1], ["d", 4], ["b", 2]].map(([uid, turn], i) => ({ uid, turn, tieUid: ties[i] || null })) });
  assert.deepEqual(places(L.upgrade(old([]))), { c: "1", a: "2", d: "3", b: "4" });
  assert.deepEqual(places(L.upgrade(old([0, "x", "x"]))), { c: "1", a: "T2", d: "T2", b: "4" });
  assert.deepEqual(places(L.upgrade(old(["x", "x"]))), { a: "T1", c: "T1", d: "3", b: "4" });
  assert.equal(L.upgrade(old([])).status, "playing");
});

/* ---------- clock: Brussels, independent of the machine's zone ---------- */
const t = s => Date.parse(s);

test("times and dates are Brussels, winter and summer, also just after midnight", () => {
  assert.equal(L.clock("2026-12-29T18:36:00Z"), "19:36");
  assert.equal(L.clock("2026-07-01T18:36:00Z"), "20:36");
  assert.equal(L.day(t("2026-12-28T22:59:00Z")), "2026-12-28");
  assert.equal(L.day(t("2026-12-28T23:01:00Z")), "2026-12-29");
});

test("starting a pod laid out earlier uses the moment you press Start", () => {
  const g = { ...pod(), date: "2026-12-28", autoDate: "2026-12-28", startedAt: "2026-12-28T09:45:00.000Z" };
  g.participants.forEach(p => delete p.turn);
  L.begin(g, t("2026-12-29T18:36:00Z"));
  assert.equal(L.clock(g.startedAt), "19:36"); assert.equal(g.date, "2026-12-29");
  assert.deepEqual(g.participants.map(p => p.turn), [1, 2, 3, 4]);
  const picked = { ...pod(), date: "2026-12-20", autoDate: "2026-12-28" };
  L.begin(picked, t("2026-12-29T18:36:00Z")); assert.equal(picked.date, "2026-12-20");   // hand-picked date stays
});

test("fixing a deck in setup keeps the clock; coming back hours later restarts it", () => {
  const g = pod();
  L.begin(g, t("2026-12-29T18:00:00Z"));
  L.begin(g, t("2026-12-29T18:20:00Z")); assert.equal(L.clock(g.startedAt), "19:00");
  L.begin(g, t("2026-12-29T22:00:00Z")); assert.equal(L.clock(g.startedAt), "23:00");
});

test("a running game with a leftover start time drops it and gets the right date", () => {
  const left = { ...pod(), status: "playing", date: "2026-12-28", startedAt: "2026-12-28T09:45:00Z" };
  L.markOut(left, "b"); L.upgrade(left, t("2026-12-29T18:40:00Z"));
  assert.equal(left.startedAt, undefined); assert.equal(left.date, "2026-12-29");
  assert.equal(L.standing(left).length, 3);                      // who's out is untouched
  const real = { ...pod(), status: "playing", date: "2026-12-29", autoDate: "2026-12-29", startedAt: "2026-12-29T18:00:00Z" };
  L.upgrade(real, t("2026-12-30T09:00:00Z"));                    // left open overnight: still last night's game
  assert.equal(real.date, "2026-12-29"); assert.ok(real.startedAt);
});

test("game length is only kept when believable", () => {
  assert.equal(L.minutes({ startedAt: "2026-12-29T18:00:00Z", endedAt: "2026-12-29T19:30:00Z" }), 90);
  assert.equal(L.minutes({ startedAt: "2026-12-29T08:00:00Z", endedAt: "2026-12-29T19:30:00Z" }), null);
  assert.equal(L.minutes({ endedAt: "2026-12-29T19:30:00Z" }), null);
});
