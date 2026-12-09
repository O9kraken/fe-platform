function htmlPage(body, stylesheet = "", scripts = "") {
  return `<!doctype html>
<html lang="ru">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Проект ZERO/STACK</title>${stylesheet}
</head>
<body>
${body}${scripts}
</body>
</html>
`;
}

const styleTag = '\n  <link rel="stylesheet" href="style.css">';
const scriptTag = name => `\n  <script src="${name}"></script>`;

function exportWebHtml(source) {
  const stylesheet = /<link\b[^>]*\bhref\s*=\s*["'](?:\.\/)?style\.css["']/i.test(source) ? "" : styleTag;
  const script = /<script\b[^>]*\bsrc\s*=\s*["'](?:\.\/)?script\.js["']/i.test(source) ? "" : scriptTag("script.js");
  if (!/<html[\s>]/i.test(source)) return htmlPage(source.replace(/^\s*<!doctype html\s*>/i, ""), stylesheet, script);
  const withStyles = /<\/head\s*>/i.test(source)
    ? source.replace(/<\/head\s*>/i, closing => `${stylesheet}\n${closing}`)
    : source.replace(/<html[^>]*>/i, opening => `${opening}\n<head>${stylesheet}\n</head>`);
  const closing = /<\/body\s*>/i.test(withStyles) ? /<\/body\s*>/i : /<\/html\s*>/i;
  return closing.test(withStyles) ? withStyles.replace(closing, tag => `${script}\n${tag}`) : withStyles + script;
}

export function labExportFiles(mode, files, options = {}) {
  const { compiled, schema = "", react, reactDom, reactLicense, reactDomLicense, reactGlobals = "" } = options;
  if (mode === "web") return {
    "index.html": exportWebHtml(files.html || ""), "style.css": files.css || "", "script.js": files.js || "",
    "README.md": "# Веб-проект ZERO/STACK\n\nОткрой index.html. Для модулей или запросов к соседним файлам запускай проект через локальный HTTP-сервер.\n",
  };
  if (mode === "js") return {
    "index.html": htmlPage("<p>Открой консоль разработчика, чтобы увидеть вывод.</p>", "", scriptTag("script.js")),
    "script.js": files.js || "",
    "README.md": "# Проект JavaScript\n\nОткрой index.html и консоль браузера. Код без браузерных API можно запустить командой `node script.js`.\n",
  };
  if (mode === "ts" && typeof compiled !== "string") return {
    "main.ts": files.ts || "",
    "README.md": "# Черновик TypeScript\n\nИсходник main.ts сохранён. Лаборатория не смогла собрать превью. Исправь синтаксис и повтори запуск или используй TypeScript в своём проекте.\n",
  };
  if (mode === "ts") return {
    "index.html": htmlPage("<p>Открой консоль разработчика, чтобы увидеть вывод.</p>", "", scriptTag("main.js")),
    "main.ts": files.ts || "", "main.js": compiled,
    "README.md": "# Проект TypeScript\n\nmain.ts — исходник. main.js — снимок после компиляции в лаборатории. Открой index.html для запуска. После правок main.ts повторно скомпилируй код. Компиляция в лаборатории удаляет типы без проверки типов.\n",
  };
  if (mode === "react" && (!react || !reactDom || typeof compiled !== "string")) return {
    "App.jsx": files.jsx || "", "style.css": files.css || "",
    "README.md": "# Черновик React\n\nСохранены App.jsx и style.css. Готовое превью появится после успешной компиляции и загрузки библиотек React при повторном экспорте.\n",
  };
  if (mode === "react") return {
    "index.html": htmlPage('<div id="root"></div>', styleTag, ["react.js", "react-dom.js", "preview.js"].map(scriptTag).join("")),
    "App.jsx": files.jsx || "", "style.css": files.css || "", "preview.js": `${reactGlobals}\n${compiled}`,
    "react.js": react, "react-dom.js": reactDom,
    "LICENSE-react.txt": reactLicense, "LICENSE-react-dom.txt": reactDomLicense,
    "README.md": "# Проект React\n\nОткрой index.html, чтобы увидеть готовое превью. App.jsx хранит исходник, а preview.js — результат компиляции для снимка. После изменения JSX пересобери превью в лаборатории или перенеси App.jsx в свой React-проект.\n",
  };
  if (mode === "api") return {
    "server.js": `import express from "express";\n\n${files.js || ""}\n${/\.listen\s*\(/.test(files.js || "") ? "" : '\napp.listen(3000, "127.0.0.1", () => console.log("http://127.0.0.1:3000"));\n'}`,
    "package.json": JSON.stringify({ private: true, type: "module", scripts: { start: "node server.js" }, dependencies: { express: "^4.22.3" } }, null, 2) + "\n",
    "README.md": "# Учебный API\n\nВыполни `npm install`, затем `npm start`. Файл рассчитан на стандартные маршруты Express. Браузерный `app.inject` относится к симулятору и не является API Express. Перед запуском своих расширений проверь код, который выполняется в Node.js.\n",
  };
  if (mode === "sql") return {
    "schema.sql": schema, "query.sql": files.sql || "",
    "README.md": "# Проект SQL\n\nВ установленном SQLite открой новую локальную базу. Выполни `.read schema.sql`, затем `.read query.sql`. Лаборатория использует SQLite, а поведение PostgreSQL может отличаться.\n",
  };
  throw new TypeError("Неизвестный формат лаборатории.");
}

export async function saveLabArchive(entries, mode) {
  const { zipSync, strToU8 } = await import("/vendor/fflate/browser.js");
  const files = Object.fromEntries(Object.entries(entries).map(([name, data]) => [name, typeof data === "string" ? strToU8(data) : data]));
  const bytes = zipSync(files, { level: 1 });
  const url = URL.createObjectURL(new Blob([bytes], { type: "application/zip" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `zerostack-${mode}.zip`;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
