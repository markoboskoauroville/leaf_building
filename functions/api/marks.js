// The bookmarks. GET: those this visitor may see (a signed-in user also gets the deleted ones, to bring them back).
// POST {action}: create, rename, move, delete (recoverable), restore — any signed-in user; public — admins only.
import { json, clean, allMarks, visible, rid, history, audit } from "../_lib.js";
const RESERVED = new Set(["api", "admin", "prijava", "racun", "uredi", "media", "up", "index", "robots", "app", "style"]);
export function slugify(title, taken) {
  const base = String(title).toLowerCase().replace(/đ/g, "d").normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40).replace(/-+$/, "") || "oznaka";
  let s = RESERVED.has(base) ? base + "-1" : base, i = 1;
  while (taken.has(s)) s = `${base}-${++i}`;
  return s;
}
const pub = (m) => ({ id: m.id, slug: m.slug, kind: m.kind, title: m.title, tab: m.tab, title_en: m.title_en || "", tab_en: m.tab_en || "", public: m.public === 1, deleted: m.deleted === 1 });

export async function onRequestGet({ env, data }) {
  const all = await allMarks(env), who = data.who;
  return json({ canEdit: !!who, admin: who?.role === "admin", marks: all.filter((m) => visible(m, who)).map(pub),
    deleted: who ? all.filter((m) => m.deleted).map(pub) : [] });
}

export async function onRequestPost({ request, env, data }) {
  const who = data.who;
  if (!who) return json({ error: "login" }, 401);
  const b = (await request.json().catch(() => null)) || {};
  const all = await allMarks(env), now = Date.now();
  const m = all.find((x) => x.id === b.id);
  const save = async (row, what) => {
    await env.EDITS.batch([env.EDITS.prepare("INSERT INTO marks (id, slug, kind, title, tab, title_en, tab_en, pos, public, deleted, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET title = excluded.title, tab = excluded.tab, title_en = excluded.title_en, tab_en = excluded.tab_en, pos = excluded.pos, public = excluded.public, deleted = excluded.deleted, at = excluded.at")
      .bind(row.id, row.slug, row.kind, row.title, row.tab, row.title_en || null, row.tab_en || null, row.pos, row.public, row.deleted, now), history(env, "marks", row.id, row, who.email)]);
    await audit(env, who.email, `${what}: ${row.title}`);
    return json({ ok: true, mark: pub(row) });
  };
  if (b.action === "create") {
    const title = clean(b.title, 120); if (!title) return json({ error: "title" }, 400);
    const tab = clean(b.tab, 40) || title.slice(0, 40);
    const row = { id: rid(8), slug: slugify(title, new Set(all.map((x) => x.slug))), kind: "notes", title, tab,
      pos: Math.max(0, ...all.map((x) => x.pos)) + 1, public: 0, deleted: 0 };
    return save(row, "nova oznaka");
  }
  if (!m) return json({ error: "nomark" }, 404);
  if (b.action === "rename") {
    const title = clean(b.title, 120); if (!title) return json({ error: "title" }, 400);
    const tab = clean(b.tab, 40) || title.slice(0, 40);
    const title_en = b.title_en === undefined ? m.title_en : clean(b.title_en, 120, true), tab_en = b.tab_en === undefined ? m.tab_en : clean(b.tab_en, 40, true);
    if (title_en === null || tab_en === null) return json({ error: "input" }, 400);
    return save({ ...m, title, tab, title_en, tab_en: tab_en || (title_en || "").slice(0, 40) }, "preimenovana oznaka");
  }
  if (b.action === "move") {
    const live = all.filter((x) => !x.deleted), i = live.findIndex((x) => x.id === m.id), j = i + (b.dir < 0 ? -1 : 1);
    if (i < 0 || j < 0 || j >= live.length) return json({ ok: true, mark: pub(m) });
    const o = live[j], st = [];
    for (const [x, pos] of [[m, o.pos], [o, m.pos]]) {
      const p = pos === x.pos ? pos + (x === m ? (b.dir < 0 ? -0.5 : 0.5) : 0) : pos;
      st.push(env.EDITS.prepare("UPDATE marks SET pos = ?, at = ? WHERE id = ?").bind(p, now, x.id));
    }
    await env.EDITS.batch(st);
    return json({ ok: true });
  }
  if (b.action === "delete") return save({ ...m, deleted: 1 }, "obrisana oznaka");
  if (b.action === "restore") return save({ ...m, deleted: 0 }, "vraćena oznaka");
  if (b.action === "public") {
    if (who.role !== "admin") return json({ error: "admin" }, 403);
    return save({ ...m, public: b.on ? 1 : 0 }, b.on ? "oznaka javna" : "oznaka privatna");
  }
  return json({ error: "action" }, 400);
}
