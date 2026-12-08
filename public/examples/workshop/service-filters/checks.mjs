import assert from "node:assert/strict";
import test from "node:test";
import { filterServices, services } from "./catalog.mjs";

const ids = items => items.map(item => item.id);

test("поиск без категории различает совпадение и промах", () => {
  assert.deepEqual(ids(filterServices(services, "сайт", "all")), ["site", "review"]);
  assert.deepEqual(filterServices(services, "доставка", "all"), []);
});

test("поиск и категория применяются одновременно", () => {
  assert.deepEqual(ids(filterServices(services, "сайт", "web")), ["site"]);
});

test("регистр и пробелы по краям не меняют результат", () => {
  assert.deepEqual(ids(filterServices(services, "  САЙТ  ", "review")), ["review"]);
});

test("пустой поиск оставляет фильтр категории и сохраняет исходные данные", () => {
  const frozen = Object.freeze(services.map(item => Object.freeze({ ...item })));
  assert.deepEqual(ids(filterServices(frozen, "", "web")), ["site", "form"]);
  assert.deepEqual(ids(filterServices(frozen, "", "all")), ["site", "form", "review"]);
  assert.deepEqual(ids(frozen), ["site", "form", "review"]);
});
