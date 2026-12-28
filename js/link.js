/* link.js — the "link another phone" code (pure, node-testable).
   A code is `<token>.<gistId>`, carried either bare (copy/paste) or in a URL *fragment*
   (`…/#link=<code>`, what the QR holds). Fragments are never sent to a server; app.js also
   strips it from the address bar before doing anything else. The code contains the GitHub
   token, so the UI must present it as a password. */

export const makeCode = ({ token, gistId }) => gistId ? `${token}.${gistId}` : token;

export const makeLink = (cfg, pageUrl) => `${String(pageUrl).split(/[?#]/)[0]}#link=${makeCode(cfg)}`;

/* accepts a full link, a bare code, or just a GitHub token (first-time setup);
   returns {token, gistId|null}, or null when it's none of those. */
export function parseLink(text) {
  let s = String(text ?? "").trim();
  const at = s.indexOf("#link=");
  if (at >= 0) s = s.slice(at + 6);
  try { s = decodeURIComponent(s); } catch { return null; }
  const m = s.trim().match(/^((?:github_pat_|gh[a-z]_)[A-Za-z0-9_]{10,})(?:\.([0-9a-f]{20,64}))?$/);
  return m ? { token: m[1], gistId: m[2] || null } : null;
}
