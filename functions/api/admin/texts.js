// Every text of the site that an admin changed (admins only). Same append-only table as the page texts, so the backup has them:
// "t:hr:<original wording>" / "t:en:<original wording>" for interface texts, "f:<page>:<field>[-en]" for a page's own texts.
// text null = back to the original.
import { json, clean, history, audit } from "../../_lib.js";
export const MAX_KEY = 600, MAX = 5000;
const holes = (s) => new Set([...s.matchAll(/\{[#=]?(\d)\}/g)].map((m) => m[1]));
export function textItem(it) {
  if (!it || typeof it.name !== "string") return null;
  const t = /^t:(hr|en):([^\u0000-\u001f]+)$/.exec(it.name), f = /^f:[a-z0-9-]{1,60}:[a-z0-9_-]{1,40}$/.test(it.name);
  if (!f && !(t && t[2].length <= MAX_KEY)) return null;
  if (it.text === null) return { name: it.name, text: null };
  const text = clean(it.text, MAX); if (text === null) return null;
  if (t) { const have = holes(t[2]); for (const n of holes(text)) if (have.size && !have.has(n)) return null; }
  return { name: it.name, text };
}
export const latest = (env, from, to) =>
  env.EDITS.prepare("SELECT name, text FROM edits WHERE id IN (SELECT MAX(id) FROM edits WHERE name >= ? AND name < ? GROUP BY name) AND text IS NOT NULL").bind(from, to).all().then((r) => r.results);
export async function onRequestGet({ env }) {
  const [t, f, g] = await Promise.all([latest(env, "t:", "t;"), latest(env, "f:", "f;"),
    env.EDITS.prepare("SELECT name FROM glossgrp WHERE deleted = 0 ORDER BY pos").all().then((r) => r.results)]);
  return json({ edits: [...t, ...f].map((r) => [r.name, r.text]), groups: g.map((x) => x.name) });
}
export async function onRequestPost({ request, env, data }) {
  const b = await request.json().catch(() => null);
  const items = Array.isArray(b?.items) && b.items.length && b.items.length <= 4 ? b.items.map(textItem) : null;
  if (!items || items.includes(null)) return json({ error: "input" }, 400);
  const now = Date.now(), st = [];
  for (const it of items) st.push(env.EDITS.prepare("INSERT INTO edits (name, text, at) VALUES (?, ?, ?)").bind(it.name, it.text, now),
    history(env, "edits", it.name, { text: it.text }, data.who.email));
  await env.EDITS.batch(st);
  await audit(env, data.who.email, `tekst promijenjen: ${items[0].name.slice(0, 80)}`);
  return json({ ok: true, items });
}
