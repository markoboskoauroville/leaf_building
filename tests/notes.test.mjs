import test from "node:test";
import assert from "node:assert/strict";
import { clean } from "../functions/api/notes.js";
import { foreign, mayWrite, session, COOKIE } from "../functions/api/_s.js";

const req = (headers) => new Request("https://a.example/api/notes", { method: "POST", headers });

test("text is plain, bounded, without control characters", () => {
  assert.equal(clean("  a\r\nb\u0000‮ ", 10), "a\nb");
  assert.equal(clean("x".repeat(11), 10), null);
  assert.equal(clean("   ", 10), null);
  assert.equal(clean(5, 10), null);
});

test("only the site's own JSON requests may write", () => {
  const ok = { origin: "https://a.example", "content-type": "application/json" };
  assert.equal(foreign(req(ok)), false);
  assert.equal(foreign(req({ ...ok, origin: "https://evil.example" })), true);
  assert.equal(foreign(req({ ...ok, "content-type": "text/plain" })), true);
  assert.equal(foreign(req({ ...ok, "sec-fetch-site": "same-site" })), true);
});

test("the cookie must match the secret", async () => {
  const env = { EDIT_TOKEN: "s3cret" };
  assert.equal(await mayWrite(req({}), env), false);
  assert.equal(await mayWrite(req({ cookie: `${COOKIE}=${await session("s3cret")}` }), env), true);
  assert.equal(await mayWrite(req({ cookie: `${COOKIE}=${await session("other")}` }), env), false);
  assert.equal(await mayWrite(req({ cookie: `${COOKIE}=${await session("s3cret")}` }), {}), false);
});
