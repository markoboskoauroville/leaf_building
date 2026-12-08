import { json, settings, audit, clean, normEmail } from "../../_lib.js";
// GET / POST the site's settings (admins only): link = the old private link may still sign in ("1"/"0"),
// link_user = the user that link signs in, contact = the address shown to a Google account that is not a user here.
export const onRequestGet = async ({ env }) => json({ settings: await settings(env), linkKey: !!env.EDIT_TOKEN });
export async function onRequestPost({ request, env, data }) {
  const b = (await request.json().catch(() => null)) || {}, st = [], what = [];
  if (b.link != null) { st.push(["link", b.link ? "1" : "0"]); what.push(`poveznica ${b.link ? "uključena" : "isključena"}`); }
  if (b.link_user != null) { const e = normEmail(b.link_user).slice(0, 254); st.push(["link_user", e]); what.push(`poveznica za ${e}`); }
  if (b.contact != null) { const c = clean(b.contact, 200, true); if (c === null) return json({ error: "input" }, 400); st.push(["contact", c]); what.push("kontakt"); }
  if (!st.length) return json({ error: "input" }, 400);
  await env.EDITS.batch(st.map(([k, v]) => env.EDITS.prepare("INSERT INTO settings (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v").bind(k, v)));
  await audit(env, data.who.email, "postavke: " + what.join(", "));
  return json({ ok: true, settings: await settings(env) });
}
