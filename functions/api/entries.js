// The entries of a bookmark, one kind each: text, link or photo (like a note in Google Keep).
// GET ?mark=<id>: the entries, when the visitor may see the bookmark. POST {action}: add, edit, move, copy, delete, restore (signed in).
import { json, clean, cleanUrl, markById, visible, rid, history } from "../_lib.js";
import { categories, tagsIn } from "../_tags.mjs";
export const KINDS = ["text", "link", "photo"];
export function entryData(kind, d) {
  d = d && typeof d === "object" ? d : {};
  const title = clean(d.title, 300, true);
  if (title === null) return null;
  if (kind === "text") { const text = clean(d.text, 50000, true); return text === null || (!text && !title) ? null : { title, text }; }
  if (kind === "link") { const url = cleanUrl(d.url), text = clean(d.text, 5000, true); return url && text !== null ? { title, url, text } : null; }
  if (kind === "photo") { const img = typeof d.img === "string" && /^[0-9a-f]{24}$/.test(d.img) ? d.img : null, text = clean(d.text, 5000, true); return img && text !== null ? { title, img, text } : null; }
  return null;
}
const out = (e) => ({ id: e.id, kind: e.kind, data: JSON.parse(e.data), at: e.at, by: e.by });

export async function onRequestGet({ request, env, data }) {
  const m = await markById(env, new URL(request.url).searchParams.get("mark"));
  if (!visible(m, data.who)) return json({ error: "login" }, data.who ? 404 : 401);
  const { results } = await env.EDITS.prepare("SELECT id, kind, data, at, by FROM entries WHERE mark = ? AND deleted = 0 ORDER BY pos, id").bind(m.id).all();
  return json({ canEdit: !!data.who, entries: results.map(out) });
}

export async function onRequestPost({ request, env, data }) {
  const who = data.who;
  if (!who) return json({ error: "login" }, 401);
  const b = (await request.json().catch(() => null)) || {};
  const now = Date.now(), db = env.EDITS;
  const edge = async (mark, top) => (await db.prepare(`SELECT ${top ? "MIN" : "MAX"}(pos) AS p FROM entries WHERE mark = ? AND deleted = 0`).bind(mark).first()).p;
  const put = async (row) => {
    await db.batch([db.prepare("INSERT INTO entries (id, mark, pos, kind, data, deleted, at, by) VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET mark = excluded.mark, pos = excluded.pos, data = excluded.data, deleted = excluded.deleted, at = excluded.at, by = excluded.by")
      .bind(row.id, row.mark, row.pos, row.kind, JSON.stringify(row.data), row.deleted, now, who.email), history(env, "entries", row.id, row, who.email)]);
    return json({ ok: true, entry: { id: row.id, kind: row.kind, data: row.data, at: now, by: who.email }, mark: row.mark });
  };
  const target = async (id) => { const m = await markById(env, id); return m && !m.deleted ? m : null; };
  const tagged = async (d) => { const tags = tagsIn(await categories(env), d.title + " " + (d.text || "")); return tags.length ? { ...d, tags } : d; };
  const upOk = async (d) => !d.img || !!(await db.prepare("SELECT id FROM uploads WHERE id = ?").bind(d.img).first());
  if (b.action === "add") {
    const m = await target(b.mark); if (!m) return json({ error: "nomark" }, 404);
    if (!KINDS.includes(b.kind)) return json({ error: "kind" }, 400);
    const d = entryData(b.kind, b.data); if (!d || !(await upOk(d))) return json({ error: "input" }, 400);
    const top = b.top !== false, e = await edge(m.id, top);
    return put({ id: rid(10), mark: m.id, pos: e === null ? 0 : top ? e - 1 : e + 1, kind: b.kind, data: await tagged(d), deleted: 0 });
  }
  const e = typeof b.id === "string" && b.id.length <= 40 ? await db.prepare("SELECT * FROM entries WHERE id = ?").bind(b.id).first() : null;
  if (!e) return json({ error: "noentry" }, 404);
  const row = { id: e.id, mark: e.mark, pos: e.pos, kind: e.kind, data: JSON.parse(e.data), deleted: e.deleted };
  if (b.action === "edit") {
    const d = entryData(e.kind, b.data); if (!d || !(await upOk(d))) return json({ error: "input" }, 400);
    return put({ ...row, data: await tagged(d) });
  }
  if (b.action === "delete") return put({ ...row, deleted: 1 });
  if (b.action === "restore") return put({ ...row, deleted: 0 });
  if (b.action === "move" && b.to) {
    const m = await target(b.to); if (!m) return json({ error: "nomark" }, 404);
    const p = await edge(m.id, true);
    return put({ ...row, mark: m.id, pos: p === null ? 0 : p - 1 });
  }
  if (b.action === "move") {
    const nb = await db.prepare(`SELECT id, pos FROM entries WHERE mark = ? AND deleted = 0 AND ${b.dir < 0 ? "(pos < ? OR (pos = ? AND id < ?)) ORDER BY pos DESC, id DESC" : "(pos > ? OR (pos = ? AND id > ?)) ORDER BY pos, id"} LIMIT 1`)
      .bind(e.mark, e.pos, e.pos, e.id).first();
    if (!nb) return json({ ok: true });
    const [a, c] = nb.pos === e.pos ? [b.dir < 0 ? e.pos - 0.5 : e.pos + 0.5, nb.pos] : [nb.pos, e.pos];
    await db.batch([db.prepare("UPDATE entries SET pos = ? WHERE id = ?").bind(a, e.id), db.prepare("UPDATE entries SET pos = ? WHERE id = ?").bind(c, nb.id)]);
    return json({ ok: true });
  }
  if (b.action === "copy") {
    const m = await target(b.to || e.mark); if (!m) return json({ error: "nomark" }, 404);
    let pos;
    if (m.id === e.mark) { const nx = await db.prepare("SELECT MIN(pos) AS p FROM entries WHERE mark = ? AND deleted = 0 AND pos > ?").bind(e.mark, e.pos).first(); pos = nx.p === null ? e.pos + 1 : (e.pos + nx.p) / 2; }
    else { const p = await edge(m.id, true); pos = p === null ? 0 : p - 1; }
    return put({ ...row, id: rid(10), mark: m.id, pos, deleted: 0 });
  }
  return json({ error: "action" }, 400);
}
