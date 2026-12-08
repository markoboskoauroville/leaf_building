// GET a picture: signed in, or the picture belongs to a live entry of a public bookmark. Served as an image only, never run.
export async function onRequestGet({ params, env, data }) {
  const id = String(params.id || "");
  const no = () => new Response("404", { status: 404, headers: { "content-type": "text/plain" } });
  if (!/^[0-9a-f]{24}$/.test(id)) return no();
  if (!data.who) {
    const ok = await env.EDITS.prepare("SELECT e.id FROM entries e JOIN marks m ON m.id = e.mark WHERE e.deleted = 0 AND m.deleted = 0 AND m.public = 1 AND e.data LIKE ? LIMIT 1")
      .bind(`%"img":"${id}"%`).first();
    if (!ok) return no();
  }
  const hit = await env.DB.getWithMetadata("up:" + id, { type: "arrayBuffer" });
  if (!hit.value) return no();
  return new Response(hit.value, { headers: { "content-type": hit.metadata?.type || "application/octet-stream", "content-disposition": "inline",
    "cache-control": data.who ? "private, max-age=86400" : "private, max-age=600", "content-security-policy": "default-src 'none'; sandbox" } });
}
