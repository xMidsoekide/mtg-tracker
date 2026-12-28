import { test } from "node:test";
import assert from "node:assert/strict";
import { makeCode, makeLink, parseLink } from "../js/link.js";
import { mergeStates, isPristine, syncSig } from "../js/merge.js";

const token = "github_pat_11ABCDEFG0abcdefghij_KLMNOP", gistId = "0123456789abcdef0123456789abcdef";

test("link round-trips through a URL, and through the bare code", () => {
  const url = makeLink({ token, gistId }, "https://x.github.io/mtg-tracker/?a=1#old");
  assert.equal(url, `https://x.github.io/mtg-tracker/#link=${token}.${gistId}`);
  assert.deepEqual(parseLink(url), { token, gistId });
  assert.deepEqual(parseLink(`  ${makeCode({ token, gistId })}\n`), { token, gistId });
});

test("a plain GitHub token still works (first-time setup)", () => {
  assert.deepEqual(parseLink("ghp_abcdefghijklmnop1234"), { token: "ghp_abcdefghijklmnop1234", gistId: null });
});

test("anything else is rejected", () => {
  for (const x of ["", null, "hello", "https://example.com/", "#link=", "#link=%", `${token}.not-a-gist`, `${token}.${gistId}/../../user`])
    assert.equal(parseLink(x), null, String(x));
});

const seedState = () => ({ players: [{ id: "me" }], decks: [{ id: "d_a", theme: "seed" }],
  games: [{ id: "g1" }, { id: "g2" }], deleted: { games: [], decks: [] }, settings: { minGames: 2 }, updatedAt: "2026-12-28" });
const realState = () => ({ players: [{ id: "me" }], decks: [{ id: "d_a", theme: "renamed before stamps existed" }],
  games: [{ id: "g1" }, { id: "g_x", m: "2026-08-01" }], deleted: { games: [], decks: [] }, settings: { minGames: 5 }, updatedAt: "2026-08-01" });

test("linking an untouched phone adopts the cloud copy as is", () => {
  assert.ok(isPristine(seedState()));
  const out = mergeStates(seedState(), realState(), "remote");
  assert.deepEqual(out, realState());     // no seed game g2 sneaking back in, remote theme + settings kept
});

test("linking a phone that has its own games keeps both, cloud wins unstamped ties", () => {
  const mine = seedState();
  mine.games.push({ id: "g_mine", m: "2026-12-28" });
  assert.ok(!isPristine(mine));
  const out = mergeStates(mine, realState(), "remote");
  assert.deepEqual(out.games.map(g => g.id).sort(), ["g1", "g2", "g_mine", "g_x"]);
  assert.equal(out.decks[0].theme, "renamed before stamps existed");
  assert.equal(out.settings.minGames, 5);
});

test("syncSig notices an edit (same ids, newer stamp) and a new player", () => {
  const a = realState(), b = realState(), c = realState();
  b.games[1].m = "2026-09-01";
  c.players.push({ id: "p2", m: "2026-09-01" });
  assert.notEqual(syncSig(a), syncSig(b));
  assert.notEqual(syncSig(a), syncSig(c));
  assert.equal(syncSig(a), syncSig(realState()));
});
