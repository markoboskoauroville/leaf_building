// Edited texts. Append only: every save is a new row, the newest row of a name wins, text NULL means "back to the original".
import { json, mayWrite, foreign, body } from "./_s.js";
export const MAX_NAME = 200, MAX_TEXT = 2000, PER_MINUTE = 30, PER_DAY = 1000;

export function clean(s, max) {
  if (typeof s !== "string") return null;
  const t = s.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f‪-‮⁦-⁩]/g, "").trim();
  return t && t.length <= max ? t : null;
}

export async function onRequest({ request, env }) {
  if (request.method === "GET") {
    const { results } = await env.EDITS.prepare("SELECT name, text FROM edits WHERE id IN (SELECT MAX(id) FROM edits GROUP BY name) AND text IS NOT NULL").all();
    return json({ canEdit: await mayWrite(request, env), edits: results.map((r) => [r.name, r.text]) });
  }
  if (request.method !== "POST") return json({ error: "method" }, 405, { allow: "GET, POST" });
  if (foreign(request)) return json({ error: "origin" }, 403);
  if (!(await mayWrite(request, env))) return json({ error: "key" }, 403);
  const data = await body(request, 12000);
  const name = clean(data?.name, MAX_NAME);
  const text = data && data.text === null ? null : clean(data?.text, MAX_TEXT);
  if (!name || (data.text !== null && text === null)) return json({ error: "input" }, 400);
  const now = Date.now();
  const n = await env.EDITS.prepare("SELECT COALESCE(SUM(at > ?), 0) AS minute, COUNT(*) AS day FROM edits WHERE at > ?").bind(now - 60000, now - 86400000).first();
  if (n.minute >= PER_MINUTE || n.day >= PER_DAY) return json({ error: "rate" }, 429, { "retry-after": "60" });
  await env.EDITS.prepare("INSERT INTO edits (name, text, at) VALUES (?, ?, ?)").bind(name, text, now).run();
  return json({ ok: true, text });
}
