import { getUser, googleIdToken, loginResponse, json, settings, throttled, failed, TOO_MANY, canGoogle, clientId } from "../_lib.js";
// POST {credential}: the ID token from Sign in with Google. Only an address that already is an active user here, with Google sign-in on.
// The Google account id (sub) is remembered at the first sign-in and must match afterwards.
export async function onRequestPost({ request, env }) {
  const { credential = "" } = await request.json().catch(() => ({}));
  if (await throttled(env, request, "google")) return json({ error: "many" }, 429);
  const g = await googleIdToken(credential, clientId(env));
  if (!g) { await failed(env, request, "google"); return json({ error: "google" }, 401); }
  const u = await getUser(env, g.email);
  if (!u || u.disabled) return json({ error: "notcreated", contact: (await settings(env)).contact, email: g.email }, 403);
  if (!canGoogle(u)) return json({ error: "nogoogle" }, 403);
  if (u.googleSub && u.googleSub !== g.sub) return json({ error: "google" }, 401);
  u.googleSub = g.sub;
  return loginResponse(env, request, u, "google");
}
