// The changes to the big list of terms (the bookmark of kind "gloss"): a term's title, explanation and group, new terms, deleted
// terms (recoverable), new groups. The list itself stays in its page; this is only what was changed on the site.
// id "o:<original title>" = a change of a term of the page, "n:<random>" = a new term. Every explanation written or generated is kept
// (vers, at most 12); sel is the one shown, copied and printed; text = vers[sel].
import { json, clean, allMarks, visible, rid, history } from "../_lib.js";
const GRP = /^[A-Za-z0-9_-]{1,24}$/;
export async function onRequestGet({ env, data }) {
  const m = (await allMarks(env)).find((x) => x.kind === "gloss");
  if (!visible(m, data.who)) return json({ error: "login" }, data.who ? 404 : 401);
  const [it, gr] = await Promise.all([env.EDITS.prepare("SELECT id, grp, title, text, vers, sel, en, deleted FROM gloss").all(),
    env.EDITS.prepare("SELECT code, name, pos, deleted FROM glossgrp ORDER BY pos").all()]);
  return json({ canEdit: !!data.who, items: it.results.map((r) => ({ ...r, vers: r.vers ? JSON.parse(r.vers) : [r.text], sel: r.sel || 0, en: r.en ? JSON.parse(r.en) : [] })), groups: gr.results });
}
export async function onRequestPost({ request, env, data }) {
  const who = data.who;
  if (!who) return json({ error: "login" }, 401);
  const b = (await request.json().catch(() => null)) || {};
  const now = Date.now(), db = env.EDITS;
  if (b.action === "save") {
    let id = b.id;
    if (id == null) id = "n:" + rid(8);
    else if (typeof id !== "string" || !/^(o:[\s\S]{1,200}|n:[0-9a-f]{16})$/.test(id)) return json({ error: "id" }, 400);
    const title = clean(b.title, 200), grp = String(b.grp || "");
    const vers = (Array.isArray(b.versions) ? b.versions : [b.text]).map((v) => clean(v, 5000, true));
    const sel = Number.isInteger(b.sel) ? b.sel : 0;
    if (!title || !GRP.test(grp) || !vers.length || vers.length > 12 || vers.includes(null) || sel < 0 || sel >= vers.length) return json({ error: "input" }, 400);
    const text = vers[sel];
    // the English of each version, as generated: {src: the Croatian it was made from, term, text}; shown only while the Croatian is unchanged
    const en = vers.map((_, i) => { const x = Array.isArray(b.en) ? b.en[i] : null; if (!x || typeof x !== "object") return null;
      const o = { src: clean(x.src, 5000, true), term: clean(x.term, 200, true), text: clean(x.text, 5000, true) }; return o.src && o.text ? o : null; });
    const row = { id, grp, title, text, vers, sel, en, deleted: 0 };
    await db.batch([db.prepare("INSERT INTO gloss (id, grp, title, text, vers, sel, en, deleted, at, by) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?) ON CONFLICT(id) DO UPDATE SET grp = excluded.grp, title = excluded.title, text = excluded.text, vers = excluded.vers, sel = excluded.sel, en = excluded.en, deleted = 0, at = excluded.at, by = excluded.by")
      .bind(id, grp, title, text, JSON.stringify(vers), sel, JSON.stringify(en), now, who.email), history(env, "gloss", id, row, who.email)]);
    return json({ ok: true, item: row });
  }
  if (b.action === "delete" || b.action === "restore") {
    if (typeof b.id !== "string" || b.id.length > 210) return json({ error: "id" }, 400);
    const cur = await db.prepare("SELECT * FROM gloss WHERE id = ?").bind(b.id).first();
    const row = cur ? { id: cur.id, grp: cur.grp, title: cur.title, text: cur.text } : { id: b.id, grp: String(b.grp || ""), title: clean(b.title, 200), text: clean(b.text, 5000, true) ?? "" };
    if (!row.title || !GRP.test(row.grp)) return json({ error: "input" }, 400);
    row.deleted = b.action === "delete" ? 1 : 0;
    await db.batch([db.prepare("INSERT INTO gloss (id, grp, title, text, deleted, at, by) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET deleted = excluded.deleted, at = excluded.at, by = excluded.by")
      .bind(row.id, row.grp, row.title, row.text, row.deleted, now, who.email), history(env, "gloss", row.id, row, who.email)]);
    return json({ ok: true, item: row });
  }
  if (b.action === "group") {
    const name = clean(b.name, 80); if (!name) return json({ error: "input" }, 400);
    const code = b.code == null ? "x" + rid(4) : String(b.code);
    if (!GRP.test(code)) return json({ error: "input" }, 400);
    const pos = Number.isFinite(b.pos) ? b.pos : now, del = b.deleted ? 1 : 0;
    await db.batch([db.prepare("INSERT INTO glossgrp (code, name, pos, deleted, at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(code) DO UPDATE SET name = excluded.name, deleted = excluded.deleted, at = excluded.at")
      .bind(code, name, pos, del, now), history(env, "glossgrp", code, { code, name, deleted: del }, who.email)]);
    return json({ ok: true, group: { code, name, pos, deleted: del } });
  }
  return json({ error: "action" }, 400);
}
