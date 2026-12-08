import test from "node:test";
import assert from "node:assert/strict";
import { clean, cleanUrl, visible } from "../functions/_lib.js";
import { writeAllowed, addUser, editUser } from "../functions/_users.mjs";
import { usedPaths, tabs, dress } from "../functions/[[path]].js";
import { slugify } from "../functions/api/marks.js";
import { entryData } from "../functions/api/entries.js";
import { sniff } from "../functions/api/up/index.js";
import { fieldName } from "../functions/api/notes.js";

test("text is plain and bounded", () => {
  assert.equal(clean("  a\r\nb\u0000‮ ", 10), "a\nb");
  assert.equal(clean("x".repeat(11), 10), null);
  assert.equal(clean("   ", 10), null);
  assert.equal(clean("", 10, true), "");
  assert.equal(clean(5, 10), null);
});
test("only web links", () => {
  assert.equal(cleanUrl("javascript:alert(1)"), null);
  assert.equal(cleanUrl("data:text/html,x"), null);
  assert.equal(cleanUrl("https://a.example/x"), "https://a.example/x");
});
test("private unless public", () => {
  const m = { public: 0, deleted: 0 };
  assert.equal(visible(m, null), false);
  assert.equal(visible(m, { email: "a" }), true);
  assert.equal(visible({ public: 1, deleted: 0 }, null), true);
  assert.equal(visible({ public: 1, deleted: 1 }, null), false);
  assert.equal(visible(undefined, { email: "a" }), false);
});
test("writes only from this site, as JSON or bytes", () => {
  const h = (o) => new Headers(o);
  assert.equal(writeAllowed("POST", h({ "sec-fetch-site": "same-origin", "content-type": "application/json" }), "https://a"), null);
  assert.equal(writeAllowed("POST", h({ "sec-fetch-site": "cross-site", "content-type": "application/json" }), "https://a"), "origin");
  assert.equal(writeAllowed("POST", h({ origin: "https://evil", "content-type": "application/json" }), "https://a"), "origin");
  assert.equal(writeAllowed("POST", h({ origin: "https://a", "content-type": "text/plain" }), "https://a"), "type");
  assert.equal(writeAllowed("GET", h({}), "https://a"), null);
});
test("the tabs show only what the visitor may see, escaped", () => {
  const marks = [{ id: "1", slug: "a", tab: "<b>A</b>", public: 1, deleted: 0 }, { id: "2", slug: "b", tab: "B", public: 0, deleted: 0 }];
  const anon = tabs(marks, null, "1");
  assert.ok(anon.includes("&lt;b&gt;A&lt;/b&gt;") && !anon.includes('"/b"'));
  assert.ok(tabs(marks, { email: "x" }, "1").includes('"/b"'));
  const page = dress('<html><head><title>x</title></head><body><nav class="tabs" aria-label="Oznake"><a href="/b">B</a></nav><main><h1 data-mt>x</h1></main></body></html>', marks, null, { ...marks[0], title: "T<" , kind: "static" });
  assert.ok(!page.includes('href="/b"') && page.includes("<title>T&lt;</title>") && page.includes("/app.js"));
});
test("files a public page uses", () => {
  const s = usedPaths('<img src="/media/a.jpg?v=1" srcset="/media/b.jpg?v=2 800w, /media/a.jpg 1600w"><a href="https://x">x</a><script src="/k.js?v=3"></script>');
  assert.deepEqual([...s].sort(), ["/k.js", "/media/a.jpg", "/media/b.jpg"]);
});
test("slugs", () => {
  assert.equal(slugify("Đurđevac i Čakovec!", new Set()), "durdevac-i-cakovec");
  assert.equal(slugify("admin", new Set()), "admin-1");
  assert.equal(slugify("x", new Set(["x"])), "x-2");
});
test("entries keep their kind's fields only", () => {
  assert.deepEqual(entryData("text", { title: "", text: "a", url: "x" }), { title: "", text: "a" });
  assert.equal(entryData("text", { title: "", text: "" }), null);
  assert.equal(entryData("link", { url: "javascript:x" }), null);
  assert.equal(entryData("photo", { img: "../etc" }), null);
  assert.ok(entryData("photo", { img: "0123456789abcdef01234567" }));
});
test("pictures are known by their bytes", () => {
  assert.equal(sniff(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]).buffer), "image/jpeg");
  assert.equal(sniff(new TextEncoder().encode("<svg onload=x>").buffer), null);
});
test("field names", () => {
  assert.equal(fieldName("abc", "caption"), "f:abc:caption");
  assert.equal(fieldName("../x", "a"), null);
});
test("user rules: last admin, Croatian messages", async () => {
  const hash = async () => ({ salt: "00", hash: "00", iter: 1 });
  const r = await addUser({}, "a@x.hr", { email: "a@x.hr", role: "admin" }, hash, "now");
  assert.ok(r.users["a@x.hr"]);
  const e = await editUser(r.users, "b@x.hr", "a@x.hr", { role: "user" }, hash);
  assert.match(e.error, /administrator/);
});

test("the look: only listed colours and fonts reach the style sheet", async () => {
  const { checkLook, lookCss } = await import("../functions/_theme.mjs");
  assert.equal(checkLook({ light: { title: "red;}body{display:none" } }), null);
  assert.equal(checkLook({ light: { nope: "#000000" } }), null);
  assert.equal(checkLook({ font: { body: "x}@import 'a'" } }), null);
  assert.equal(checkLook({ font: { body: "constructor" } }), null);
  assert.equal(lookCss({}), "");
  const css = lookCss({ light: { title: "#AA0000" }, font: { body: "verdana" } });
  assert.ok(css.includes("#aa0000") && css.includes("Verdana") && !css.includes("<"));
});
test("changed texts: known names only, places kept", async () => {
  const { textItem } = await import("../functions/api/admin/texts.js");
  assert.deepEqual(textItem({ name: "t:en:Spremi", text: " Keep " }), { name: "t:en:Spremi", text: "Keep" });
  assert.deepEqual(textItem({ name: "f:a:story-en", text: null }), { name: "f:a:story-en", text: null });
  assert.equal(textItem({ name: "x:y", text: "a" }), null);
  assert.equal(textItem({ name: "t:hr:Spremi", text: "" }), null);
  assert.equal(textItem({ name: "t:en:Found {1}", text: "Found {2}" }), null);
});
