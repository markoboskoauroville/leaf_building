import { json } from "../../_lib.js";
// the admin home: counts and the last 100 lines of the audit
export async function onRequestGet({ env }) {
  const one = async (sql) => (await env.EDITS.prepare(sql).first()).n;
  const { results } = await env.EDITS.prepare("SELECT at, who, what FROM audit ORDER BY id DESC LIMIT 100").all();
  return json({ entries: await one("SELECT COUNT(*) AS n FROM entries WHERE deleted = 0"), uploads: await one("SELECT COUNT(*) AS n FROM uploads"),
    changes: await one("SELECT COUNT(*) AS n FROM history"), glossChanged: await one("SELECT COUNT(*) AS n FROM gloss"), audit: results });
}
