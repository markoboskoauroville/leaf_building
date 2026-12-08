// Open site: every file comes from KV ("site:<path>"). Nothing else in KV is reachable. Read only.
const SEC = {
  "x-robots-tag": "noindex, nofollow, noarchive",
  "content-security-policy": "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; media-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  "x-content-type-options": "nosniff", "referrer-policy": "no-referrer", "strict-transport-security": "max-age=63072000; includeSubDomains",
};

export function parseRange(header, size) {
  const m = /^bytes=(\d*)-(\d*)$/.exec(header || "");
  if (!m || (!m[1] && !m[2])) return null;
  const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
  const end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
  return start <= end && start < size ? [start, end] : false;
}

export async function onRequest({ request, env }) {
  if (request.method !== "GET" && request.method !== "HEAD") return new Response("Method not allowed", { status: 405, headers: { ...SEC, allow: "GET, HEAD" } });
  let path = new URL(request.url).pathname;
  if (path === "/") path = "/index.html";
  else if (!/\.[a-z0-9]+$/i.test(path)) path = path.replace(/\/$/, "") + ".html";
  if (path === "/robots.txt") return new Response("User-agent: *\nAllow: /\n", { headers: { ...SEC, "content-type": "text/plain" } });
  const hit = await env.DB.getWithMetadata("site:" + path, { type: "arrayBuffer" });
  if (!hit.value) return new Response("404", { status: 404, headers: SEC });
  const body = hit.value, size = body.byteLength;
  const headers = { ...SEC, "content-type": hit.metadata?.type || "application/octet-stream", "accept-ranges": "bytes",
    "cache-control": path.endsWith(".html") ? "no-cache" : "public, max-age=3600" };
  const head = request.method === "HEAD";
  const range = parseRange(request.headers.get("range"), size);
  if (range === false) return new Response(null, { status: 416, headers: { ...headers, "content-range": `bytes */${size}` } });
  if (range) {
    const [a, b] = range;
    return new Response(head ? null : body.slice(a, b + 1), { status: 206, headers: { ...headers, "content-range": `bytes ${a}-${b}/${size}`, "content-length": String(b - a + 1) } });
  }
  return new Response(head ? null : body, { headers: { ...headers, "content-length": String(size) } });
}
