import assert from "node:assert/strict";
import test from "node:test";
import { loadServiceCatalog } from "../public/examples/first-site/catalog.js";
import { calculateEstimate, readQuantity } from "../public/examples/first-site/estimate.js";

test("учебная смета различает ноль, незаполненное поле и недопустимое количество", () => {
  for (const [text, expected] of [["0", 0], ["10", 10], [" 3 ", 3]]) {
    assert.equal(readQuantity(text), expected, text);
  }
  for (const text of ["", " ", "-1", "11", "1.5", "Infinity", "три", null, undefined, 1]) {
    assert.equal(readQuantity(text), null, String(text));
  }
});

test("учебная смета суммирует строки и округляет только надбавку", () => {
  const lines = Object.freeze([
    Object.freeze({ unitPrice: 20000, quantity: 2 }),
    Object.freeze({ unitPrice: 5000, quantity: 1 }),
    Object.freeze({ unitPrice: 3000, quantity: 0 }),
  ]);
  assert.deepEqual(calculateEstimate(lines, false), { subtotal: 45000, surcharge: 0, total: 45000 });
  assert.deepEqual(calculateEstimate(lines, true), { subtotal: 45000, surcharge: 11250, total: 56250 });
  assert.deepEqual(calculateEstimate([{ unitPrice: 101, quantity: 2 }], true), { subtotal: 202, surcharge: 51, total: 253 });
  assert.deepEqual(calculateEstimate([], true), { subtotal: 0, surcharge: 0, total: 0 });
});

test("учебная смета различает данные, пустой каталог, HTTP и отказ сети", async () => {
  const url = "/catalog.json";
  const data = [{ id: "website", name: "Учебный сайт", unitPrice: 20000 }];
  assert.deepEqual(await loadServiceCatalog(address => {
    assert.equal(address, url);
    return Response.json(data);
  }, url), data);
  assert.deepEqual(await loadServiceCatalog(() => Response.json([]), url), []);
  await assert.rejects(loadServiceCatalog(() => new Response("not json", { status: 404 }), url), /HTTP 404/);
  const offline = new TypeError("Offline");
  await assert.rejects(loadServiceCatalog(() => Promise.reject(offline), url), issue => issue === offline);
  await assert.rejects(loadServiceCatalog(() => new Response("not json"), url), SyntaxError);
  for (const invalid of [{ items: data }, [...data, ...data], [{ ...data[0], unitPrice: "20000" }], [null]]) {
    await assert.rejects(loadServiceCatalog(() => Response.json(invalid), url), TypeError);
  }
});
