// Everything the site keeps, for the backup in the private repository (GitHub Actions, every few hours). Never a password hash or session.
import { json } from "../../_lib.js";
import { keyOk } from "./_key.js";
export async function onRequestGet({ request, env }) {
  if (!(await keyOk(request, env))) return json({ error: "key" }, 403);
  const q = async (sql) => (await env.EDITS.prepare(sql).all()).results;
  const users = (await q("SELECT data FROM users")).map((r) => { const u = JSON.parse(r.data);
    return { email: u.email, name: u.name, role: u.role, disabled: !!u.disabled, google: u.google !== false, pwAllowed: !!u.pwAllowed, created: u.created, lastLogin: u.lastLogin }; });
  return json({ at: new Date().toISOString(), users, settings: await q("SELECT k, v FROM settings ORDER BY k"),
    marks: await q("SELECT * FROM marks ORDER BY pos, id"), entries: await q("SELECT * FROM entries ORDER BY mark, pos, id"),
    gloss: await q("SELECT * FROM gloss ORDER BY id"), glossgrp: await q("SELECT * FROM glossgrp ORDER BY pos"),
    edits: await q("SELECT id, name, text, at FROM edits ORDER BY id"), uploads: await q("SELECT * FROM uploads ORDER BY at"),
    history: await q("SELECT * FROM history ORDER BY id"), audit: await q("SELECT * FROM audit ORDER BY id") });
}
