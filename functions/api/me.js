import { json, clientId } from "../_lib.js";
// who is here: a visitor (no session) or a signed-in user; the Google client id for the sign-in page
export const onRequestGet = ({ data, env }) => json(data.who
  ? { signed: true, name: data.who.name, email: data.who.email, role: data.who.role, mustChange: !!data.who.mustChange, password: !!data.who.pw, canEdit: true }
  : { signed: false, canEdit: false, client: clientId(env) });
