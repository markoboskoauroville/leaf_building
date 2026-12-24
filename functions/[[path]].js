// Pages and files. Files come from KV ("site:<path>", written by the private content push); new bookmarks ("notes") are a shell
// filled by /app.js. Private by default: without a session only public bookmarks and the files those pages use are served;
// everything else, known or not, answers the same redirect to the sign-in page (nothing tells what exists).
import { allMarks, visible, settings } from "./_lib.js";
import { lookCss, tabSlot } from "./_theme.mjs";
import { latest } from "./api/admin/texts.js";

const OPEN = new Set(["/prijava", "/prijava.js", "/style.css", "/app.css", "/app.js", "/pref.js", "/tags.js", "/racun.css", "/plexmono600.woff2", "/robots.txt"]);
const RESERVED = /^\/(api|admin|prijava|racun|uredi|media|up)(\/|$)/;
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

export function parseRange(header, size) {
  const m = /^bytes=(\d*)-(\d*)$/.exec(header || "");
  if (!m || (!m[1] && !m[2])) return null;
  const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
  const end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
  return start <= end && start < size ? [start, end] : false;
}
const login = (p) => new Response(null, { status: 302, headers: { location: "/prijava" + (p && p !== "/" ? "?n=" + encodeURIComponent(p) : "") } });

// the files the public pages use (their src/href/srcset), so a visitor may load exactly those
let usedCache = { key: "", at: 0, set: new Set() };
export function usedPaths(html) {
  const out = new Set();
  for (const m of html.matchAll(/(?:src|href)="(\/[^"?#]*)/g)) out.add(m[1]);
  for (const m of html.matchAll(/srcset="([^"]*)"/g)) for (const part of m[1].split(",")) { const u = part.trim().split(/\s+/)[0]; if (u.startsWith("/")) out.add(u.split(/[?#]/)[0]); }
  return out;
}
async function publicFiles(env, marks) {
  const pub = marks.filter((m) => visible(m, null) && m.kind !== "notes");
  const key = pub.map((m) => m.slug).join(",");
  if (usedCache.key === key && Date.now() - usedCache.at < 60000) return usedCache.set;
  const set = new Set();
  for (const m of pub) { const h = await env.DB.get("site:/" + m.slug + ".html"); if (h) for (const x of usedPaths(h)) set.add(x); }
  usedCache = { key, at: Date.now(), set };
  return set;
}

// the reader's language (hr default, en) and theme (light, dark or the system's), from the two cookies pref.js sets
export function prefsOf(request) {
  const c = request.headers.get("cookie") || "";
  return { l: /(?:^|;\s*)lang=en(?:;|$)/.test(c) ? "en" : "hr", t: (c.match(/(?:^|;\s*)theme=(dark|light)(?:;|$)/) || [])[1] || "" };
}
// every page: the language and theme on <html>, the changed texts before the dictionary, the chosen look after the style sheets
export function htmlTag(html, pf) {
  if (!html.includes('src="/pref.js')) html = html.replace("</head>", () => '<script src="/pref.js"></script></head>');
  return html.replace(/<html[^>]*>/, `<html lang="${pf.l}" data-l="${pf.l}"${pf.t ? ` data-theme="${pf.t}"` : ""}>`)
    .replace('<script src="/pref.js', '<script src="/texts.js"></script><script src="/pref.js')
    .replace("</head>", '<link rel="stylesheet" href="/theme.css"></head>');
}
// a bookmark's name in both languages, so the switch needs no reload
const both = (m, k) => m[k + "_en"] && m[k + "_en"] !== m[k] ? `<span lang="hr">${esc(m[k])}</span><span lang="en">${esc(m[k + "_en"])}</span>` : esc(m[k]);
const name = (m, pf, k) => (pf && pf.l === "en" && m[k + "_en"]) || m[k];
export function tabs(marks, who, current) {
  return marks.filter((m) => visible(m, who)).map((m) =>
    `<a href="/${esc(m.slug)}" translate="no"${m.id === current ? ' aria-current="page"' : ""} class="t${tabSlot(m.id)}${m.public ? "" : " priv"}">${both(m, "tab")}</a>`).join("");
}
// a page from KV, with the bookmarks this visitor may see, the bookmark's own title, and the app (editing, notes, PDF)
export function dress(html, marks, who, m, pf = { l: "hr", t: "" }) {
  html = html.replace(/<nav class="tabs"([^>]*)>[\s\S]*?<\/nav>/, `<nav class="tabs"$1>${tabs(marks, who, m.id)}</nav>`)
    .replace(/<title>[\s\S]*?<\/title>/, `<title>${esc(name(m, pf, "title"))}</title>`)
    .replace(/<h1([^>]*data-mt[^>]*)>[\s\S]*?<\/h1>/, (all, a) => `<h1${a} translate="no">${both(m, "title")}</h1>`)
    .replace("</head>", '<link rel="stylesheet" href="/app.css">\n<script src="/tags.js" defer></script>\n</head>')
    .replace("</main>", `<div id="biljeske" data-mark="${esc(m.id)}" data-kind="${esc(m.kind)}" data-slug="${esc(m.slug)}"></div>\n</main>`);
  return htmlTag(html.replace(/<\/body>/, '<script src="/app.js"></script>\n</body>'), pf);
}
export function shell(marks, who, m, pf = { l: "hr", t: "" }) {
  return htmlTag(`<!doctype html>
<html lang="hr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow, noarchive"><title>${esc(name(m, pf, "title"))}</title><link rel="icon" href="data:,">
<link rel="stylesheet" href="/style.css"><link rel="stylesheet" href="/app.css"><script src="/pref.js"></script><script src="/tags.js" defer></script></head>
<body><nav class="tabs" aria-label="Oznake">${tabs(marks, who, m.id)}</nav>
<div class="page"><main><header><h1 data-mt translate="no">${both(m, "title")}</h1></header>
<div id="biljeske" data-mark="${esc(m.id)}" data-kind="notes" data-slug="${esc(m.slug)}"></div></main></div>
<script src="/app.js"></script></body></html>`, pf);
}
const page = (html) => new Response(html, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "private, no-store" } });

export async function onRequest({ request, env, data }) {
  if (request.method !== "GET" && request.method !== "HEAD") return new Response("Method not allowed", { status: 405, headers: { allow: "GET, HEAD" } });
  const who = data.who || null, pf = prefsOf(request);
  const p = new URL(request.url).pathname;
  if (p === "/robots.txt") return new Response("User-agent: *\nDisallow: /\n", { headers: { "content-type": "text/plain" } });
  // the changed texts (interface wording only, never a page's own content) and the chosen look: needed before signing in too
  if (p === "/texts.js") {
    const o = { hr: {}, en: {} };
    for (const r of await latest(env, "t:", "t;")) o[r.name.slice(2, 4)][r.name.slice(5)] = r.text;
    return new Response("self.LEAFTEXT=" + JSON.stringify(o) + ";\n", { headers: { "content-type": "text/javascript; charset=utf-8", "cache-control": "private, no-cache" } });
  }
  if (p === "/theme.css") {
    let look = null; try { look = JSON.parse((await settings(env)).look); } catch (_) { /* the default look */ }
    return new Response(lookCss(look), { headers: { "content-type": "text/css; charset=utf-8", "cache-control": "private, no-cache" } });
  }
  const marks = await allMarks(env);
  const isPage = !/\.[a-z0-9]+$/i.test(p);
  if (p === "/" || p === "/index.html") {
    const first = marks.find((m) => visible(m, who));
    return first ? new Response(null, { status: 302, headers: { location: "/" + first.slug } }) : login();
  }
  if (isPage) {
    const path = p.replace(/\/$/, "");
    if (["/prijava", "/racun", "/admin", "/uredi"].includes(path)) {
      if (path === "/racun" && !who) return login(path);
      if (path === "/prijava" && who && !who.mustChange) return new Response(null, { status: 302, headers: { location: "/" } });
      if (path === "/uredi" && (await settings(env)).link !== "1") return login();
      return file(env, request, path + ".html", pf);
    }
    const m = marks.find((x) => "/" + x.slug === path);
    if (!visible(m, who) || RESERVED.test(path)) return login(path);
    if (m.kind === "notes") return page(request.method === "HEAD" ? null : shell(marks, who, m, pf));
    const html = await env.DB.get("site:" + path + ".html");
    if (html === null) return new Response("Ova stranica još nije postavljena.", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } });
    return page(request.method === "HEAD" ? null : dress(html, marks, who, m, pf));
  }
  if (/\.html$/i.test(p)) return login();   // pages only by their own address (with the visitor's rules applied)
  if (!who && !OPEN.has(p) && p !== "/uredi.js" && !(await publicFiles(env, marks)).has(p)) return login();
  return file(env, request, p);
}

async function file(env, request, path, pf) {
  const hit = await env.DB.getWithMetadata("site:" + path, { type: "arrayBuffer" });
  if (!hit.value) return new Response("404", { status: 404 });
  if (pf && /\.html$/.test(path)) return page(request.method === "HEAD" ? null : htmlTag(new TextDecoder().decode(hit.value), pf));
  const body = hit.value, size = body.byteLength, type = hit.metadata?.type || "application/octet-stream";
  const headers = { "content-type": type, "accept-ranges": "bytes",
    "cache-control": /^(text|application\/javascript)/.test(type) || /\.(html|js|css|json)$/.test(path) ? "private, no-cache" : "private, max-age=3600" };
  const head = request.method === "HEAD";
  const range = parseRange(request.headers.get("range"), size);
  if (range === false) return new Response(null, { status: 416, headers: { ...headers, "content-range": `bytes */${size}` } });
  if (range) {
    const [a, b] = range;
    return new Response(head ? null : body.slice(a, b + 1), { status: 206, headers: { ...headers, "content-range": `bytes ${a}-${b}/${size}`, "content-length": String(b - a + 1) } });
  }
  return new Response(head ? null : body, { headers: { ...headers, "content-length": String(size) } });
}
