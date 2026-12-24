// The colours and fonts of the site (admins only, see _middleware.js). Kept in settings "look", copied into history.
import { json, settings, audit, history, allMarks } from "../../_lib.js";
import { checkLook, DEFAULTS, FONTS, ROLES, COLOURS, TAB_COLOURS, tabSlot } from "../../_theme.mjs";
const read = async (env) => { try { return checkLook(JSON.parse((await settings(env)).look)); } catch (_) { return null; } };
// tabs: the six bookmark colours; tab: the first bookmark's own, for the preview
export const onRequestGet = async ({ env }) => json({ tabs: TAB_COLOURS, tab: TAB_COLOURS[tabSlot((await allMarks(env)).find((m) => !m.deleted)?.id || "")], look: (await read(env)) || { light: {}, dark: {}, font: {} }, defaults: DEFAULTS, roles: ROLES, colours: COLOURS,
  fonts: Object.entries(FONTS).map(([id, [name, stack]]) => ({ id, name, stack })) });
export async function onRequestPost({ request, env, data }) {
  const b = await request.json().catch(() => null);
  const look = checkLook(b?.reset ? {} : b?.look);
  if (!look) return json({ error: "input" }, 400);
  await env.EDITS.batch([env.EDITS.prepare("INSERT INTO settings (k, v) VALUES ('look', ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v").bind(JSON.stringify(look)),
    history(env, "settings", "look", look, data.who.email)]);
  await audit(env, data.who.email, b.reset ? "izgled vraćen na zadano" : "izgled promijenjen");
  return json({ ok: true, look });
}
