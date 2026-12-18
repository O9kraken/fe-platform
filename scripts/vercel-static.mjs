import { cp, mkdir } from "node:fs/promises";
import { dirname } from "node:path";

const files = {
  "codemirror/lib": "codemirror/lib",
  "codemirror/mode": "codemirror/mode",
  "codemirror/addon": "codemirror/addon",
  "@babel/standalone/babel.min.js": "babel/babel.min.js",
  "react/umd/react.development.js": "react/react.development.js",
  "react-dom/umd/react-dom.development.js": "react-dom/react-dom.development.js",
  "sql.js/dist/sql-wasm.js": "sqljs/sql-wasm.js",
  "sql.js/dist/sql-wasm.wasm": "sqljs/sql-wasm.wasm"
};
for (const [src, dest] of Object.entries(files)) {
  const target = "public/vendor/" + dest;
  await mkdir(dirname(target), { recursive: true });
  await cp("node_modules/" + src, target, { recursive: true });
}
