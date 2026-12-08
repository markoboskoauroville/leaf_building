// Categories and hashtags: "#Some_name" in a text attaches the category of that name (accents and case do not matter).
// The categories are the built-in ones (private file cats.json, written by the content push) and those made on the site.
export const fold = (s) => String(s).toLowerCase().replace(/đ/g, "d").normalize("NFD").replace(/[̀-ͯ()]/g, "");
export const slug = (name) => String(name).trim().replace(/[^\p{L}\p{N}-]+/gu, "_").replace(/^_+|_+$/g, "");
export async function categories(env) {
  let built = [];
  try { built = JSON.parse((await env.DB.get("site:/cats.json")) || "[]"); } catch { /* only the ones made on the site */ }
  const all = new Map(built.map((c) => [c.code, { code: c.code, name: c.name, name_en: c.name_en || "" }]));
  const { results } = await env.EDITS.prepare("SELECT code, name, name_en, deleted FROM glossgrp ORDER BY pos").all();
  for (const g of results) { if (g.deleted) all.delete(g.code); else all.set(g.code, { code: g.code, name: g.name, name_en: g.name_en || all.get(g.code)?.name_en || "" }); }
  return [...all.values()];
}
export function tagsIn(cats, text) {
  const by = new Map();
  for (const c of cats) for (const n of [c.name, c.name_en]) if (n) by.set(fold(slug(n)), c.code);
  const out = [];
  for (const m of String(text).matchAll(/(?<![\p{L}\p{N}/&#])#([\p{L}\p{N}_-]+)/gu)) { const c = by.get(fold(m[1])); if (c && !out.includes(c)) out.push(c); }
  return out;
}
