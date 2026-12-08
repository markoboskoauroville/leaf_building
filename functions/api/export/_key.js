import { sha256hex, same } from "../../_lib.js";
// the backup job's key (secret EXPORT_KEY, at least 32 characters), sent as "authorization: Bearer <key>"
export async function keyOk(request, env) {
  if (!env.EXPORT_KEY || env.EXPORT_KEY.length < 32) return false;
  const m = (request.headers.get("authorization") || "").match(/^Bearer (\S{1,200})$/);
  return !!m && same(await sha256hex(m[1]), await sha256hex(env.EXPORT_KEY));
}
