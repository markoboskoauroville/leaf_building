// Users, sessions, Google sign-in, throttling, audit, settings. Ported from MANTRA_MANIFEST kits/user-admin (_lib.js, 7.12.2026)
// with the storage moved from KV to the D1 binding EDITS (many small writes; KV keeps only files).
// A user (D1 users.data, JSON): {email, name, role: "admin"|"user", lang, disabled, google, pwAllowed, mustChange, salt, hash, iter, sv,
// created, lastLogin, lastVia, googleSub, sessions}. Rules for changing them: _users.mjs (the kit's, pure, tested).
import { addSession, findSession, dropSession, isLocked, nextLock, ABS, canPassword as canPw } from "./_users.mjs";
export { publicUser, canGoogle, canPassword } from "./_users.mjs";
export const ITER = 100000;
const enc = new TextEncoder();
export const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
const unhex = (h) => new Uint8Array((h.match(/../g) || []).map((x) => parseInt(x, 16)));
export const NOSTORE = { "cache-control": "private, no-store" };
export const json = (d, status = 200, h = {}) =>
  new Response(JSON.stringify(d), { status, headers: { "content-type": "application/json; charset=utf-8", ...NOSTORE, ...h } });
export const normEmail = (e) => String(e || "").trim().toLowerCase();
export const rid = (n = 12) => hex(crypto.getRandomValues(new Uint8Array(n)));
export const sha256hex = async (s) => hex(await crypto.subtle.digest("SHA-256", enc.encode(s)));
export const same = (a, b) => { a = String(a); b = String(b); if (a.length !== b.length) return false; let r = 0; for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i); return r === 0; };
export const clientId = (env) => env.GOOGLE_CLIENT_ID || "";

// ---- users in D1 ----
const parse = (s) => { try { return JSON.parse(s); } catch (_) { return null; } };
export async function getUser(env, email) {
  if (!email) return null;
  const r = await env.EDITS.prepare("SELECT data FROM users WHERE email = ?").bind(email).first();
  return r ? parse(r.data) : null;
}
export async function getUsers(env) {
  const { results } = await env.EDITS.prepare("SELECT data FROM users").all();
  return Object.fromEntries(results.map((r) => parse(r.data)).filter(Boolean).map((u) => [u.email, u]));
}
export const putUser = (env, u) => env.EDITS.prepare("INSERT INTO users (email, data) VALUES (?, ?) ON CONFLICT(email) DO UPDATE SET data = excluded.data").bind(u.email, JSON.stringify(u)).run();
export async function saveUsers(env, before, after) {
  const st = [];
  for (const [e, u] of Object.entries(after)) if (JSON.stringify(before[e]) !== JSON.stringify(u))
    st.push(env.EDITS.prepare("INSERT INTO users (email, data) VALUES (?, ?) ON CONFLICT(email) DO UPDATE SET data = excluded.data").bind(e, JSON.stringify(u)));
  for (const e of Object.keys(before)) if (!after[e]) st.push(env.EDITS.prepare("DELETE FROM users WHERE email = ?").bind(e));
  if (st.length) await env.EDITS.batch(st);
}
export async function hashPw(password) {
  const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
  return { salt, iter: ITER, hash: await pbkdf2(password, salt, ITER) };
}
export async function pbkdf2(password, saltHex, iter = ITER) {
  const key = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
  return hex(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: unhex(saltHex), iterations: iter }, key, 256));
}
export async function checkPassword(user, password) {
  if (!user || !user.hash || !user.salt) { await pbkdf2(password || "x", "00".repeat(16)); return false; }   // same work either way
  return same(await pbkdf2(password, user.salt, user.iter || ITER), user.hash);
}
export const verifyPw = (u, p) => checkPassword(u, p);

// ---- audit (append only) and settings ----
export async function audit(env, who, what) {
  if (!what) return;
  await env.EDITS.prepare("INSERT INTO audit (at, who, what) VALUES (?, ?, ?)").bind(Date.now(), String(who || ""), String(what).slice(0, 500)).run();
}
export const SETTINGS = { link: "1", link_user: "", contact: "" };
export async function settings(env) {
  const { results } = await env.EDITS.prepare("SELECT k, v FROM settings").all();
  return { ...SETTINGS, ...Object.fromEntries(results.map((r) => [r.k, r.v])) };
}
// every change of content keeps a full copy of the new state (who, when): the history the backup and "undo" come from
export const history = (env, tbl, key, data, by) =>
  env.EDITS.prepare("INSERT INTO history (tbl, key, data, at, by) VALUES (?, ?, ?, ?, ?)").bind(tbl, String(key), JSON.stringify(data), Date.now(), String(by || ""));

// ---- sessions (OWASP Session Management): cookie "__Host-ls=<email base64url>.<256-bit token>", HttpOnly, Secure, SameSite=Lax;
// only SHA-256(token) is kept on the user; absolute 14 days, idle 3 days (_users.mjs). New token at every sign-in.
const b64u = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64u = (s) => { try { return new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0))); } catch (_) { return null; } };
export const COOKIE = "__Host-ls";
export const cookieFor = (v, maxAge) => `${COOKIE}=${v}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
const cookieToken = (request) => {
  const m = (request.headers.get("cookie") || "").match(/(?:^|;\s*)__Host-ls=([A-Za-z0-9_-]{2,400})\.([A-Za-z0-9_-]{43})(?:;|$)/);
  return m ? { email: unb64u(m[1]), token: m[2] } : null;
};
export async function newSession(user, request, via) {
  const token = b64u(crypto.getRandomValues(new Uint8Array(32)));
  addSession(user, await sha256hex(token), Date.now(), request.headers.get("user-agent"), via);
  return cookieFor(`${b64u(enc.encode(user.email))}.${token}`, Math.round(ABS / 1000));
}
export async function readSession(env, request, ctx) {
  const c = cookieToken(request); if (!c || !c.email) return null;
  const u = await getUser(env, c.email);
  const h = await sha256hex(c.token), f = findSession(u, h, Date.now());
  if (!f) return null;
  if (f.touch && ctx && ctx.waitUntil) { f.s.s = Date.now(); ctx.waitUntil(putUser(env, u)); }
  return { email: u.email, name: u.name, role: u.role, mustChange: !!u.mustChange, pw: canPw(u), sid: h };
}
export async function endSession(env, request) {
  const c = cookieToken(request); if (!c || !c.email) return;
  const u = await getUser(env, c.email); if (!u) return;
  const h = await sha256hex(c.token);
  if ((u.sessions || []).some((s) => s.h === h)) { dropSession(u, h); await putUser(env, u); }
}
export async function loginResponse(env, request, user, via, password) {
  if (password && (user.iter || 0) < ITER) Object.assign(user, await hashPw(password));
  user.lastLogin = new Date().toISOString(); user.lastVia = via;
  const cookie = await newSession(user, request, via);
  await putUser(env, user);
  return json({ ok: true, name: user.name, role: user.role, mustChange: !!user.mustChange }, 200, { "set-cookie": cookie });
}

// ---- Google ID token: RS256 against Google's keys, iss, aud, exp, email_verified ("Verify the Google ID token on your server side") ----
let JWKS = { at: 0, keys: [] };
async function googleKeys(force) {
  if (!force && JWKS.keys.length && Date.now() < JWKS.at) return JWKS.keys;
  const r = await fetch("https://www.googleapis.com/oauth2/v3/certs");
  if (!r.ok) return JWKS.keys;
  const age = Number(((r.headers.get("cache-control") || "").match(/max-age=(\d+)/) || [])[1]) || 3600;
  JWKS = { at: Date.now() + age * 1000, keys: (await r.json()).keys || [] };
  return JWKS.keys;
}
export async function googleIdToken(jwt, cid) {
  const parts = String(jwt || "").split(".");
  if (!cid || parts.length !== 3 || jwt.length > 4096) return null;
  let head, claims;
  try { head = JSON.parse(unb64u(parts[0])); claims = JSON.parse(unb64u(parts[1])); } catch (_) { return null; }
  if (!head || head.alg !== "RS256" || !claims) return null;
  let jwk = (await googleKeys()).find((k) => k.kid === head.kid);
  if (!jwk) jwk = (await googleKeys(true)).find((k) => k.kid === head.kid);
  if (!jwk) return null;
  const key = await crypto.subtle.importKey("jwk", { kty: jwk.kty, n: jwk.n, e: jwk.e, alg: "RS256", ext: true }, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
  let sig; try { sig = Uint8Array.from(atob(parts[2].replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0)); } catch (_) { return null; }
  if (!(await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, sig, enc.encode(parts[0] + "." + parts[1])))) return null;
  const now = Date.now() / 1000;
  if (!["accounts.google.com", "https://accounts.google.com"].includes(claims.iss)) return null;
  if (claims.aud !== cid) return null;
  if (!(claims.exp > now - 30) || (claims.iat && claims.iat > now + 300)) return null;
  if (claims.email_verified !== true && claims.email_verified !== "true") return null;
  if (!claims.email || !claims.sub) return null;
  return { email: normEmail(claims.email), sub: String(claims.sub) };
}

// ---- breached passwords (Pwned Passwords, k-anonymity) ----
export async function breached(password) {
  try {
    const h = hex(await crypto.subtle.digest("SHA-1", enc.encode(password))).toUpperCase();
    const r = await fetch(`https://api.pwnedpasswords.com/range/${h.slice(0, 5)}`, { headers: { "add-padding": "true" }, signal: AbortSignal.timeout(3000) });
    if (!r.ok) return false;
    const rest = h.slice(5);
    return (await r.text()).split("\n").some((l) => { const [s, n] = l.trim().split(":"); return s === rest && Number(n) > 0; });
  } catch (_) { return false; }
}
export const BREACHED = "Ova se lozinka pojavila u poznatim curenjima podataka. Odaberite drugu.";

// ---- throttling per account and per IP (D1 table rl); the answer never says whether an account exists ----
const ipOf = (request) => request.headers.get("cf-connecting-ip") || "x";
const getRl = async (env, k) => env.EDITS.prepare("SELECT n, until FROM rl WHERE k = ? AND exp > ?").bind(k, Date.now()).first();
export async function throttled(env, request, email) {
  const now = Date.now();
  const [a, b] = await Promise.all([getRl(env, "em:" + email), getRl(env, "ip:" + ipOf(request))]);
  return isLocked(a, now) || isLocked(b, now, 30);
}
export async function failed(env, request, email) {
  const now = Date.now();
  for (const k of ["em:" + email, "ip:" + ipOf(request)]) {
    const r = nextLock(await getRl(env, k), now);
    await env.EDITS.prepare("INSERT INTO rl (k, n, until, exp) VALUES (?, ?, ?, ?) ON CONFLICT(k) DO UPDATE SET n = excluded.n, until = excluded.until, exp = excluded.exp")
      .bind(k, r.n, r.until, Math.max(now + 9e5, r.until + 6e4)).run();
  }
}
export const cleared = (env, email) => env.EDITS.prepare("DELETE FROM rl WHERE k = ? OR exp < ?").bind("em:" + email, Date.now()).run();
export const TOO_MANY = "Previše pokušaja. Pričekajte i pokušajte kasnije.";

// ---- bookmarks ("marks") and what a visitor may see ----
// A mark: {id, slug, kind: "static" | "gloss" | "notes", title, tab, pos, public, deleted}. Private unless public = 1.
export async function allMarks(env) {
  const { results } = await env.EDITS.prepare("SELECT id, slug, kind, title, tab, title_en, tab_en, pos, public, deleted, at FROM marks ORDER BY pos, id").all();
  return results;
}
export const visible = (m, who) => !!m && !m.deleted && (!!who || m.public === 1);
export async function markById(env, id) {
  if (typeof id !== "string" || id.length > 40) return null;
  return env.EDITS.prepare("SELECT id, slug, kind, title, tab, title_en, tab_en, pos, public, deleted FROM marks WHERE id = ?").bind(id).first();
}
// plain text from a request: no control or direction characters, bounded; "" allowed only when empty is fine
export function clean(s, max, empty = false) {
  if (s === undefined || s === null) s = "";
  if (typeof s !== "string") return null;
  const t = s.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f‪-‮⁦-⁩]/g, "").trim();
  if (t.length > max) return null;
  return t || empty ? t : null;
}
export const cleanUrl = (s) => {
  const t = clean(s, 2000); if (!t) return null;
  try { const u = new URL(t); return u.protocol === "https:" || u.protocol === "http:" ? u.href : null; } catch (_) { return null; }
};
