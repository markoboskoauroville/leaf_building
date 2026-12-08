// The old private link (/uredi#<key>), kept only while the admin's setting "link" is on: the key signs in the one user named in
// the setting "link_user" (a real session, like any sign-in). Ten wrong keys per IP in ten minutes, then a wait.
import { json, sha256hex, same, getUser, loginResponse, settings } from "../_lib.js";

export async function onRequestPost({ request, env }) {
  const s = await settings(env);
  if (s.link !== "1" || !env.EDIT_TOKEN) return json({ error: "off" }, 403);
  const now = Date.now(), who = (await sha256hex("ip:" + (request.headers.get("cf-connecting-ip") || ""))).slice(0, 24);
  const bad = await env.EDITS.prepare("SELECT COUNT(*) AS n FROM fails WHERE who = ? AND at > ?").bind(who, now - 600000).first();
  if (bad.n >= 10) return json({ error: "rate" }, 429, { "retry-after": "600" });
  const data = await request.json().catch(() => null);
  const ok = typeof data?.key === "string" && data.key.length < 200 && same(await sha256hex(data.key), await sha256hex(env.EDIT_TOKEN));
  const u = ok ? await getUser(env, s.link_user) : null;
  if (!u || u.disabled) {
    await env.EDITS.batch([env.EDITS.prepare("INSERT INTO fails (who, at) VALUES (?, ?)").bind(who, now),
      env.EDITS.prepare("DELETE FROM fails WHERE at < ?").bind(now - 86400000)]);
    return json({ error: "key" }, 403);
  }
  return loginResponse(env, request, u, "link");
}
