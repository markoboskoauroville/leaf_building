import { keyOk } from "../_key.js";
export async function onRequestGet({ request, env, params }) {
  if (!(await keyOk(request, env)) || !/^[0-9a-f]{24}$/.test(String(params.id))) return new Response("403", { status: 403 });
  const hit = await env.DB.getWithMetadata("up:" + params.id, { type: "arrayBuffer" });
  return hit.value ? new Response(hit.value, { headers: { "content-type": hit.metadata?.type || "application/octet-stream" } }) : new Response("404", { status: 404 });
}
