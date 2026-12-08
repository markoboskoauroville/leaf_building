// POST {title, group}: a suggested explanation of an entry in the style of the existing ones. The instructions (system and user
// template with {title} and {group}) live in the private KV value "ai:prompt", written by the private content push. Signed-in administrators only, a daily cap, a small max_tokens.
// The key is the Pages secret ANTHROPIC_API_KEY; the call is plain HTTPS to the Messages API (this Function has no build step for the SDK).
import { json, clean } from "../_lib.js";
export const PER_DAY = 100, MODEL = "claude-haiku-5-5";

export async function onRequestPost({ request, env, data }) {
  const who = data.who;
  if (!who) return json({ error: "login" }, 401);
  if (who.role !== "admin") return json({ error: "admin" }, 403);
  const P = await env.DB.get("ai:prompt", "json");
  if (!env.ANTHROPIC_API_KEY || !P) return json({ error: "nokey" }, 503);
  const b = (await request.json().catch(() => null)) || {};
  const title = clean(b.title, 200), group = clean(b.group, 80, true) ?? "";
  if (!title) return json({ error: "title" }, 400);
  const now = Date.now();
  const n = await env.EDITS.prepare("SELECT COUNT(*) AS n FROM ai WHERE at > ?").bind(now - 864e5).first();
  if (n.n >= PER_DAY) return json({ error: "aicap" }, 429);
  let r;
  try {
    r = await fetch("https://api.anthropic.com/v1/messages", { method: "POST", signal: AbortSignal.timeout(30000),
      headers: { "x-api-key": env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({ model: MODEL, max_tokens: 1000, output_config: { effort: "low" }, system: P.system,
        messages: [{ role: "user", content: P.user.replace("{title}", title).replace("{group}", group || "-") }] }) });
  } catch (_) { return json({ error: "ainet" }, 502); }
  const j = await r.json().catch(() => ({}));
  const usage = j.usage || {};
  await env.EDITS.prepare("INSERT INTO ai (at, who, term, inp, outp, ok) VALUES (?, ?, ?, ?, ?, ?)")
    .bind(now, who.email, title, usage.input_tokens || 0, usage.output_tokens || 0, r.ok ? 1 : 0).run();
  if (!r.ok) return json({ error: r.status === 400 && /credit/i.test(JSON.stringify(j)) ? "aicredit" : "aifail" }, 502);
  if (j.stop_reason === "refusal") return json({ error: "aifail" }, 502);
  // the answer: the Croatian explanation, then a line ===EN===, then the term in English on one line, then the English explanation
  const all = (j.content || []).filter((c) => c.type === "text").map((c) => c.text).join("").trim();
  const [hr, en = ""] = all.split(/^\s*===\s*EN\s*===\s*$/m);
  const strip = (s, t) => (s.toLowerCase().startsWith(t.toLowerCase()) ? s.slice(t.length).replace(/^[\s:–—-]+/, "").replace(/^./, (c) => c.toUpperCase()) : s);
  const text = strip(hr.trim(), title);
  if (!text) return json({ error: "aifail" }, 502);
  const lines = en.trim().split("\n"), term_en = (lines.shift() || "").replace(/^(term|pojam)\s*:\s*/i, "").replace(/^[*"“]+|[*"”]+$/g, "").trim();
  const text_en = term_en ? strip(lines.join("\n").trim(), term_en) : "";
  return json({ ok: true, text: text.slice(0, 2000), term_en: text_en ? term_en.slice(0, 200) : "", text_en: text_en.slice(0, 2000) });
}
