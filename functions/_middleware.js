// Every request passes here: one host, security headers, CSRF and size rules for writes, the session, the admin area.
// What a visitor without a session may see is decided by each route (pages: [[path]].js; data: api/*): private by default.
import { readSession, json, NOSTORE } from "./_lib.js";
import { mustChangeAllows, writeAllowed } from "./_users.mjs";

const GSI = "https://accounts.google.com/gsi/";
export const csp = (google) => ["default-src 'none'", `script-src 'self'${google ? ` ${GSI}client` : ""}`,
  `style-src 'self'${google ? ` 'unsafe-inline' ${GSI}style` : ""}`, "img-src 'self' data: blob:", "media-src 'self'", `connect-src 'self'${google ? ` ${GSI}` : ""}`,
  `frame-src ${google ? GSI : "'none'"}`, "font-src 'self'", "object-src 'none'", "base-uri 'none'", "form-action 'self'", "frame-ancestors 'none'"].join("; ");
export const SEC = {
  "x-frame-options": "DENY", "x-content-type-options": "nosniff",
  "referrer-policy": "strict-origin-when-cross-origin",   // Google sign-in checks the origin from the Referer: only the origin leaves
  "strict-transport-security": "max-age=63072000; includeSubDomains", "x-robots-tag": "noindex, nofollow, noarchive",
  "cross-origin-opener-policy": "same-origin-allow-popups", "permissions-policy": "camera=(self), microphone=(), geolocation=(), payment=(), usb=()",
};
export const GOOGLE_PAGES = new Set(["/prijava", "/prijava.html"]);
const MAX_BODY = 64 * 1024;   // JSON; an upload (POST /api/up) has its own limit
export function withSec(res, path) {
  const out = new Response(res.body, res);
  for (const [k, v] of Object.entries(SEC)) out.headers.set(k, v);
  out.headers.set("content-security-policy", csp(GOOGLE_PAGES.has(path)));
  if (!out.headers.get("cache-control")) out.headers.set("cache-control", NOSTORE["cache-control"]);
  return out;
}

export async function onRequest(ctx) {
  const { request, env } = ctx;
  const url = new URL(request.url), p = url.pathname;
  if (!env.EDITS || !env.DB) return withSec(new Response("Nije dostupno.", { status: 503 }), p);
  if (env.SITE_HOST && url.host !== env.SITE_HOST) {   // one address: the pages.dev and preview addresses lead to it
    if (request.method !== "GET" && request.method !== "HEAD") return withSec(json({ error: "host" }, 403), p);
    return withSec(new Response(null, { status: 301, headers: { location: `https://${env.SITE_HOST}${p}${url.search}` } }), p);
  }
  const bad = writeAllowed(request.method, request.headers, url.origin);   // CSRF: writes only from this site's own pages
  if (bad) return withSec(json({ error: bad }, 403), p);
  if (!["GET", "HEAD", "OPTIONS", "DELETE"].includes(request.method) && p !== "/api/up" && Number(request.headers.get("content-length")) > MAX_BODY)
    return withSec(json({ error: "size" }, 413), p);
  const who = await readSession(env, request, ctx);
  if (who && who.mustChange && !mustChangeAllows(p)) {
    if (p.startsWith("/api/")) return withSec(json({ error: "mustchange" }, 403), p);
    return withSec(new Response(null, { status: 302, headers: { location: "/racun" } }), p);
  }
  const adminArea = p === "/admin" || p === "/admin.js" || p === "/admin-sadrzaj.js" || p.startsWith("/api/admin/");
  if (adminArea && (!who || who.role !== "admin")) {
    if (p.startsWith("/api/")) return withSec(json({ error: who ? "admin" : "login" }, who ? 403 : 401), p);
    return withSec(new Response(null, { status: 302, headers: { location: who ? "/" : "/prijava?n=" + encodeURIComponent(p) } }), p);
  }
  ctx.data.who = who;
  return withSec(await ctx.next(), p);
}
