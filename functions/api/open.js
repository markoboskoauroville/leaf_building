// The secret (from the private link) is exchanged once for an HttpOnly cookie.
import { json, COOKIE, sha, session, same, foreign, body } from "./_s.js";

export async function onRequest({ request, env }) {
  if (request.method !== "POST") return json({ error: "method" }, 405, { allow: "POST" });
  if (foreign(request)) return json({ error: "origin" }, 403);
  const now = Date.now(), who = (await sha("ip:" + (request.headers.get("cf-connecting-ip") || ""))).slice(0, 24);
  const bad = await env.EDITS.prepare("SELECT COUNT(*) AS n FROM fails WHERE who = ? AND at > ?").bind(who, now - 600000).first();
  if (bad.n >= 10) return json({ error: "rate" }, 429, { "retry-after": "600" });
  const data = await body(request, 500);
  const ok = !!env.EDIT_TOKEN && typeof data?.key === "string" && same(await sha(data.key), await sha(env.EDIT_TOKEN));
  if (!ok) {
    await env.EDITS.batch([env.EDITS.prepare("INSERT INTO fails (who, at) VALUES (?, ?)").bind(who, now),
      env.EDITS.prepare("DELETE FROM fails WHERE at < ?").bind(now - 86400000)]);
    return json({ error: "key" }, 403);
  }
  return json({ ok: true }, 200, { "set-cookie": `${COOKIE}=${await session(env.EDIT_TOKEN)}; Path=/; Max-Age=34560000; Secure; HttpOnly; SameSite=Strict` });
}
