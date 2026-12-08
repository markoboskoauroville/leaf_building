import { cookieFor, endSession } from "../_lib.js";
// GET from our own pages (the menu link) or POST: the session ends on the server, the cookie is cleared.
export async function onRequest({ request, env }) {
  const sfs = request.headers.get("sec-fetch-site");
  if (request.method === "POST" || !sfs || sfs === "same-origin" || sfs === "none") await endSession(env, request);
  return new Response(null, { status: 302, headers: { location: "/prijava", "set-cookie": cookieFor("", 0), "cache-control": "no-store", "clear-site-data": '"cache"' } });
}
