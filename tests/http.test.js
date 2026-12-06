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
  for (const path of ["/", "/app"]) assert.equal((await fetch(base + path)).status, 200);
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
