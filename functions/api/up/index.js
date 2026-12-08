// POST a picture (the bytes, application/octet-stream), at most 8 MB, signed in. The type is read from the bytes themselves
// (JPEG, PNG, WebP, GIF); anything else is refused. Kept in KV "up:<id>" and listed in D1 uploads.
import { json, rid } from "../../_lib.js";
export const MAX = 8 * 1024 * 1024, PER_DAY = 300;
export function sniff(b) {
  const u = new Uint8Array(b.slice(0, 12));
  if (u[0] === 0xff && u[1] === 0xd8 && u[2] === 0xff) return "image/jpeg";
  if (u[0] === 0x89 && u[1] === 0x50 && u[2] === 0x4e && u[3] === 0x47) return "image/png";
  if (String.fromCharCode(...u.slice(0, 4)) === "RIFF" && String.fromCharCode(...u.slice(8, 12)) === "WEBP") return "image/webp";
  if (String.fromCharCode(...u.slice(0, 4)) === "GIF8") return "image/gif";
  return null;
}
export async function onRequestPost({ request, env, data }) {
  if (!data.who) return json({ error: "login" }, 401);
  if (Number(request.headers.get("content-length") || 0) > MAX) return json({ error: "size" }, 413);
  const n = await env.EDITS.prepare("SELECT COUNT(*) AS n FROM uploads WHERE at > ?").bind(Date.now() - 864e5).first();
  if (n.n >= PER_DAY) return json({ error: "rate" }, 429);
  const body = await request.arrayBuffer();
  if (!body.byteLength || body.byteLength > MAX) return json({ error: "size" }, 413);
  const type = sniff(body);
  if (!type) return json({ error: "type" }, 415);
  const id = rid(12);
  await env.DB.put("up:" + id, body, { metadata: { type } });
  await env.EDITS.prepare("INSERT INTO uploads (id, type, size, at, by) VALUES (?, ?, ?, ?, ?)").bind(id, type, body.byteLength, Date.now(), data.who.email).run();
  return json({ ok: true, id });
}
