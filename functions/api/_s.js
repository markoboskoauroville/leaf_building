// Shared by the two write routes. Anyone may read; writing needs the cookie that /api/open gives for the secret.
export const H = {
  "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex, nofollow, noarchive",
  "x-content-type-options": "nosniff", "referrer-policy": "no-referrer", "content-security-policy": "default-src 'none'; frame-ancestors 'none'",
  "strict-transport-security": "max-age=63072000; includeSubDomains",
};
export const json = (body, status = 200, extra = {}) => new Response(JSON.stringify(body), { status, headers: { ...H, ...extra } });
export const COOKIE = "__Host-e";
const enc = new TextEncoder();
const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
export const sha = async (s) => hex(await crypto.subtle.digest("SHA-256", enc.encode(s)));
export async function session(secret) {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", key, enc.encode("session-v1")));
}
export function same(a, b) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
export async function mayWrite(request, env) {
  if (!env.EDIT_TOKEN) return false;
  const m = (request.headers.get("cookie") || "").match(/(?:^|;\s*)__Host-e=([0-9a-f]{64})/);
  return !!m && same(m[1], await session(env.EDIT_TOKEN));
}
// CSRF: a write must come from this site's own pages, as JSON.
export function foreign(request) {
  const origin = request.headers.get("origin"), site = request.headers.get("sec-fetch-site");
  return origin !== new URL(request.url).origin || (site && site !== "same-origin")
    || !/^application\/json\b/i.test(request.headers.get("content-type") || "");
}
export async function body(request, max) {
  if (Number(request.headers.get("content-length") || 0) > max) return null;
  const raw = await request.text();
  if (raw.length > max) return null;
  try { const v = JSON.parse(raw); return v && typeof v === "object" ? v : null; } catch { return null; }
}
