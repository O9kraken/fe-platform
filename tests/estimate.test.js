import assert from "node:assert/strict";
import test from "node:test";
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
