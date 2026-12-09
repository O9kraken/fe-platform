import assert from "node:assert/strict";
import { once } from "node:events";
import test from "node:test";

process.env.DATABASE_URL ||= "postgresql://test:test@localhost:5432/zerostack";
process.env.JWT_SECRET ||= "isolated-test-session-secret-2026";
const { default: app } = await import("../server/app.js");

test("лендинг, вход, защита документов и 404 доступны через Express", async t => {
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}`;
  for (const path of ["/", "/app"]) {
    const response = await fetch(base + path);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "no-cache");
  }
  for (const path of ["/api/me", "/api/docs", "/api/admin/users"]) {
    assert.equal((await fetch(base + path)).status, 401, path);
  }
  assert.equal((await fetch(base + "/api/unknown")).status, 404);
  const logout = await fetch(base + "/api/auth/logout", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: "{}",
  });
  assert.equal(logout.status, 200);
  assert.match(logout.headers.get("set-cookie"), /^fe_session=;/);
});

test("учебный мини-сайт отдаёт связанные страницы и общий CSS", async t => {
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}/examples/first-site/`;
  const pages = ["index.html", "services.html", "contacts.html"];
  const titles = new Set();
  for (const page of pages) {
    const response = await fetch(base + page);
    assert.equal(response.status, 200, page);
    const html = await response.text();
    const title = html.match(/<title>([^<]+)<\/title>/)?.[1];
    assert.ok(title && !titles.has(title), page);
    titles.add(title);
    const navigation = html.match(/<nav\b[^>]*>([\s\S]+?)<\/nav>/)?.[1];
    assert.ok(navigation, page);
    const links = [...navigation.matchAll(/<a href="([^"]+)"([^>]*)>/g)];
    assert.deepEqual(links.map(([, href]) => href), pages, page);
    assert.deepEqual(links.filter(([, , attrs]) => attrs.includes('aria-current="page"')).map(([, href]) => href), [page]);
    assert.match(html, /href="css\/style\.css(?:\?v=\d+)?"/);
    if (page === "services.html") {
      assert.match(html, /<script type="module" src="services\.js\?v=\d+"/);
      assert.match(html, /<form id="estimate-form" novalidate hidden>/);
    }
  }
  const css = await fetch(base + "css/style.css");
  assert.equal(css.status, 200);
  assert.match(css.headers.get("content-type"), /^text\/css/);
  for (const script of ["services.js", "estimate.js", "catalog.js", "react-estimate.js"]) {
    const response = await fetch(base + script);
    assert.equal(response.status, 200, script);
    assert.match(response.headers.get("content-type"), /javascript/);
  }
  const react = await fetch(base + "react-estimate.html");
  assert.equal(react.status, 200);
  assert.match(await react.text(), /<script type="module" src="react-estimate\.js"><\/script>/);
  const types = await fetch(base + "typed-estimate.ts");
  assert.equal(types.status, 200);
  assert.match(types.headers.get("content-type"), /^text\/plain/);
  assert.match(await types.text(), /export function estimateOne\(/);
  const catalog = await fetch(base + "catalog.json");
  assert.equal(catalog.status, 200);
  assert.match(catalog.headers.get("content-type"), /^application\/json/);
  assert.equal((await catalog.json()).length, 3);
  const workshop = new URL("../workshop/service-filters/service-filters.bundle", base);
  const bundle = await fetch(workshop);
  assert.equal(bundle.status, 200);
  assert.match((await bundle.text()).slice(0, 40), /^# v[23] git bundle/);
});
