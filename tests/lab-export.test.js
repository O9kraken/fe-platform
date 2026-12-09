import assert from "node:assert/strict";
import test from "node:test";
import { strToU8, strFromU8, unzipSync, zipSync } from "fflate";
import { labExportFiles } from "../public/js/lab-export.js";

test("веб-архив подключает сохранённые CSS и JS один раз", () => {
  const source = '<!doctype html><html lang="ru"><head><title>Старт</title><link rel="stylesheet" href="./style.css"></head><body><h1>Привет</h1></body></html>';
  const output = labExportFiles("web", { html: source, css: "h1 { color: teal; }", js: "console.log('Готово');" });
  assert.equal((output["index.html"].match(/style\.css/g) || []).length, 1);
  assert.match(output["index.html"], /<script src="script\.js"><\/script>\s*<\/body>/);
  assert.match(labExportFiles("web", { html: "<h1>Проект</h1>" })["index.html"], /^<!doctype html>[\s\S]*<h1>Проект<\/h1>/);
  const archive = unzipSync(zipSync(Object.fromEntries(Object.entries(output).map(([name, text]) => [name, strToU8(text)]))));
  for (const [name, text] of Object.entries(output)) assert.equal(strFromU8(archive[name]), text, name);
});

test("лаборатория сохраняет исходники, снимки компиляции и схему", () => {
  assert.equal(labExportFiles("js", { js: "1 + 1" })["script.js"], "1 + 1");
  const ts = labExportFiles("ts", { ts: "const x: number = 1;" }, { compiled: "const x = 1;" });
  assert.equal(ts["main.ts"], "const x: number = 1;");
  assert.equal(ts["main.js"], "const x = 1;");
  assert.deepEqual(Object.keys(labExportFiles("ts", { ts: "const x:" })), ["main.ts", "README.md"]);
  const react = labExportFiles("react", { jsx: "const App = () => <b />;" }, {
    react: strToU8("runtime"), reactDom: strToU8("dom"), reactLicense: strToU8("MIT"), reactDomLicense: strToU8("MIT"),
    reactGlobals: "// globals", compiled: "// compiled"
  });
  assert.match(react["index.html"], /react\.js[\s\S]*react-dom\.js[\s\S]*preview\.js/);
  assert.equal(react["preview.js"], "// globals\n// compiled");
  assert.equal(strFromU8(react["LICENSE-react.txt"]), "MIT");
  assert.deepEqual(Object.keys(labExportFiles("react", { jsx: "const App = (" })), ["App.jsx", "style.css", "README.md"]);
  const api = labExportFiles("api", { js: 'const app = express();\napp.get("/", (req, res) => res.send("ok"));' });
  assert.match(api["server.js"], /^import express[\s\S]*app\.listen\(/);
  assert.equal(JSON.parse(api["package.json"]).scripts.start, "node server.js");
  const sql = labExportFiles("sql", { sql: "SELECT * FROM tasks;" }, { schema: "CREATE TABLE tasks(id INTEGER);" });
  assert.equal(sql["schema.sql"], "CREATE TABLE tasks(id INTEGER);");
  assert.equal(sql["query.sql"], "SELECT * FROM tasks;");
});
