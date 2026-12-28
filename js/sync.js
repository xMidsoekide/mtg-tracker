/* Cloud sync via an unlisted ("secret") GitHub Gist holding one JSON file.
   The token lives ONLY in localStorage (never inside the synced data, so it
   never gets pushed to the gist). A fine-grained PAT with just the Gists
   permission is enough. Any token of the same GitHub account finds the gist. */

const CFG_KEY = "mtg-sync-cfg";
const FILE = "mtg-tracker.json";
const API = "https://api.github.com";

let cfg = {};
try { cfg = JSON.parse(localStorage.getItem(CFG_KEY) || "{}"); } catch { cfg = {}; }
const save = () => localStorage.setItem(CFG_KEY, JSON.stringify(cfg));

export const isConfigured = () => !!cfg.token;
export const getConfig = () => ({ gistId: cfg.gistId || null, lastSync: cfg.lastSync || null, hasToken: !!cfg.token, authError: !!cfg.authError });
export const credentials = () => ({ token: cfg.token, gistId: cfg.gistId || null });   // for the link code
export const disconnect = () => { cfg = {}; save(); };
/* start using these credentials (caller has already checked them with peek) */
export const adopt = (token, gistId) => { cfg = { token, gistId: gistId || null }; save(); };

const fail = (code, msg) => Object.assign(new Error(msg), { code });

async function req(url, opts = {}, token = cfg.token) {
  // cache-bust query + no-store option avoid the browser serving a stale (~60s) cached
  // response. NOTE: don't add a Cache-Control *header* — it's not CORS-safelisted and
  // triggers a preflight GitHub rejects ("Failed to fetch").
  const u = url + (url.includes("?") ? "&" : "?") + "_=" + Date.now();
  let r;
  try {
    r = await fetch(u, { ...opts, cache: "no-store",
      headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json" } });
  } catch { throw fail("offline", "Can't reach GitHub — saved on this phone, will sync later"); }
  if (r.status === 403 && r.headers.get("x-ratelimit-remaining") === "0") throw fail("rate", "GitHub is rate-limiting — try again in a bit");
  if (r.status === 401 || r.status === 403) {
    if (token === cfg.token) { cfg.authError = true; save(); }   // sticky: settings asks for a new token
    throw fail("auth", r.status === 401 ? "GitHub token expired or revoked" : "Token rejected — check it has the Gists permission");
  }
  if (r.status === 404) throw fail("gone", "The cloud copy (gist) wasn't found on GitHub");
  if (!r.ok) throw fail("http", `GitHub error ${r.status}`);
  return r;
}
const synced = () => { cfg.lastSync = new Date().toISOString(); delete cfg.authError; save(); };

async function readGist(id, token) {
  const j = await (await req(`${API}/gists/${id}`, {}, token)).json();
  const f = j.files?.[FILE];
  if (!f) return null;
  if (!f.truncated || !f.raw_url) return JSON.parse(f.content);
  const raw = await fetch(f.raw_url);
  if (!raw.ok) throw fail("http", `GitHub error ${raw.status}`);
  return JSON.parse(await raw.text());
}

/* the account's existing tracker gist, else null */
async function findGist(token) {
  for (let page = 1; page <= 10; page++) {
    const list = await (await req(`${API}/gists?per_page=100&page=${page}`, {}, token)).json();
    const found = (list || []).find(g => g.files && g.files[FILE]);
    if (found) return found.id;
    if (!list || list.length < 100) break;
  }
  return null;
}

/* look at what a token/link points to WITHOUT connecting: {gistId, state}, both null when the
   account has no tracker data yet. Lets the UI confirm before anything is merged or uploaded. */
export async function peek(token, gistId = null) {
  const id = gistId || await findGist(token);
  return { gistId: id, state: id ? await readGist(id, token) : null };
}

export async function push(content) {
  const files = { [FILE]: { content } };
  if (cfg.gistId) await req(`${API}/gists/${cfg.gistId}`, { method: "PATCH", body: JSON.stringify({ files }) });
  else {
    const r = await req(`${API}/gists`, { method: "POST", body: JSON.stringify({ description: "MTG Commander Tracker data", public: false, files }) });
    cfg.gistId = (await r.json()).id;
  }
  synced();
}

export async function pull() {
  if (!cfg.gistId) return null;
  const state = await readGist(cfg.gistId);
  synced();
  return state;
}
