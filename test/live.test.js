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
