import { getUser, putUser, hashPw, verifyPw, json, newSession, throttled, failed, breached, canPassword } from "../_lib.js";
import { changeOwn } from "../_users.mjs";
// POST {current, password}: a signed-in user changes their own password; the other sessions end, this one is renewed.
export async function onRequestPost({ request, env, data }) {
  if (!data.who) return json({ error: "login" }, 401);
  const b = await request.json().catch(() => ({}));
  if (await throttled(env, request, data.who.email)) return json({ error: "many" }, 429);
  const u = await getUser(env, data.who.email);
  if (!u) return json({ error: "login" }, 401);
  if (!canPassword(u)) return json({ error: "nopassword" }, 400);
  const r = await changeOwn(u, b.current, b.password, hashPw, verifyPw);
  if (r.error) { if (r.error === "wrong") await failed(env, request, data.who.email); return json({ error: r.error, why: r.why || null }, 400); }
  if (await breached(String(b.password))) return json({ error: "breached" }, 400);
  const cookie = await newSession(r.user, request, "password");
  await putUser(env, r.user);
  return json({ ok: true }, 200, { "set-cookie": cookie });
}
