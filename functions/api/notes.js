// Edited texts of the fixed pages (an element with data-e="<field>" on the bookmark <slug>; stored as "f:<slug>:<field>").
// Append only: every save is a new row, the newest row of a name wins, text NULL means "back to the original".
// GET ?page=<slug>: the texts of that page, only when the visitor may see it. POST: a signed-in user.
import { json, clean, allMarks, visible, history } from "../_lib.js";
export const MAX_TEXT = 5000, PER_MINUTE = 60, PER_DAY = 3000;
export const fieldName = (slug, field) => /^[a-z0-9-]{1,60}$/.test(slug || "") && /^[a-z0-9_-]{1,40}$/.test(field || "") ? `f:${slug}:${field}` : null;

export async function onRequest({ request, env, data }) {
  const who = data.who;
  if (request.method === "GET") {
    const slug = new URL(request.url).searchParams.get("page") || "";
    const m = (await allMarks(env)).find((x) => x.slug === slug);
    if (!visible(m, who)) return json({ error: "login" }, who ? 404 : 401);
    const pre = `f:${slug}:`;
    const { results } = await env.EDITS.prepare("SELECT name, text FROM edits WHERE id IN (SELECT MAX(id) FROM edits WHERE name >= ? AND name < ? GROUP BY name) AND text IS NOT NULL")
      .bind(pre, pre + "￿").all();
    return json({ canEdit: !!who, edits: results.map((r) => [r.name.slice(pre.length), r.text]) });
  }
  if (request.method !== "POST") return json({ error: "method" }, 405, { allow: "GET, POST" });
  if (!who) return json({ error: "login" }, 401);
  const b = await request.json().catch(() => null);
  const name = fieldName(b?.page, b?.field);
  const text = b && b.text === null ? null : clean(b?.text, MAX_TEXT);
  if (!name || (b.text !== null && text === null)) return json({ error: "input" }, 400);
  const m = (await allMarks(env)).find((x) => x.slug === b.page);
  if (!visible(m, who)) return json({ error: "input" }, 400);
  const now = Date.now();
  const n = await env.EDITS.prepare("SELECT COALESCE(SUM(at > ?), 0) AS minute, COUNT(*) AS day FROM edits WHERE at > ?").bind(now - 60000, now - 86400000).first();
  if (n.minute >= PER_MINUTE || n.day >= PER_DAY) return json({ error: "rate" }, 429, { "retry-after": "60" });
  await env.EDITS.batch([env.EDITS.prepare("INSERT INTO edits (name, text, at) VALUES (?, ?, ?)").bind(name, text, now),
    history(env, "edits", name, { text }, who.email)]);
  return json({ ok: true, text });
}
