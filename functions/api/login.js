import { getUser, normEmail, checkPassword, loginResponse, json, throttled, failed, cleared, canPassword } from "../_lib.js";
// POST {email, password}. One answer and the same work for an unknown name, a wrong password, a disabled account or password sign-in off.
export async function onRequestPost({ request, env }) {
  const b = await request.json().catch(() => ({}));
  const email = normEmail(b.email).slice(0, 254), password = String(b.password || "");
  if (!email || !password || password.length > 200) return json({ error: "empty" }, 400);
  if (await throttled(env, request, email)) return json({ error: "many" }, 429);
  const u = await getUser(env, email);
  const ok = await checkPassword(u && canPassword(u) ? u : null, password);
  if (!ok || u.disabled) { await failed(env, request, email); return json({ error: "wrong" }, 401); }
  await cleared(env, email);
  return loginResponse(env, request, u, "password", password);
}
