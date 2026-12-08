const WORKSHOP_EXERCISE = "workshop-service-filter";
const WORKSHOP_DOCUMENT = "workshop-service-filters";
const WORKSHOP_ASSETS = "/examples/workshop/service-filters/";
const workshopStates = { draft: "Черновик", changes: "Есть замечания", ready: "Проверки пройдены", complete: "Задача завершена" };

function workshopReview(state) {
  const issues = [];
  if (!/^fix\/[a-z0-9]+(?:-[a-z0-9]+)*$/.test(state.branch || "")) issues.push("Укажи рабочую ветку вида fix/catalog-filters.");
  if (typeof state.problem !== "string" || !state.problem.trim()) issues.push("Опиши, при каких действиях воспроизводился баг.");
  if (typeof state.changes !== "string" || !state.changes.trim()) issues.push("Объясни, что изменилось в условии фильтрации.");
  if (typeof state.verification !== "string" || !state.verification.trim()) issues.push("Запиши команду тестов и проверенный сценарий.");
  if (!state.check?.total || state.check.passed !== state.check.total) issues.push("Прогони тесты текущего кода в лаборатории. Для завершения должны пройти все проверки.");
  return issues;
}

function recordWorkshopCheck(id, files, results) {
  if (id !== WORKSHOP_EXERCISE) return;
  const current = Store.get("code")[id]?.js ?? findEx(id).files.js;
  if (files.js !== current) return;
  const state = Store.get(WORKSHOP_DOCUMENT);
  const passed = results.filter(result => result.ok).length;
  state.check = { passed, total: results.length };
  if (passed !== results.length && ["ready", "complete"].includes(state.stage)) state.stage = "draft";
  Store.save(WORKSHOP_DOCUMENT);
}

function invalidateWorkshopCheck(id, previous, next) {
  if (id !== WORKSHOP_EXERCISE || previous === next) return;
  const state = Store.get(WORKSHOP_DOCUMENT);
  if (!state.check) return;
  delete state.check;
  if (["ready", "complete"].includes(state.stage)) state.stage = "draft";
  Store.save(WORKSHOP_DOCUMENT);
}

function renderWorkshop(root) {
  const state = Store.get(WORKSHOP_DOCUMENT);
  const status = workshopStates[state.stage] || workshopStates.draft;
  const time = new Intl.DateTimeFormat("ru-RU", { dateStyle: "short", timeStyle: "short" });
  const history = Array.isArray(state.history) ? state.history.filter(entry => entry && Number.isFinite(entry.at) && Math.abs(entry.at) < 8e15 && workshopStates[entry.stage]) : [];
  const latest = history.at(-1);
  root.innerHTML = `
    <a class="academy-back" href="#projects">← Все проекты</a>
    <header class="academy-intro"><div><p>Учебная рабочая задача · JavaScript</p>
      <h2 tabindex="-1">Заявка на исправление фильтров</h2>
      <p>Посетитель ищет «сайт», выбирает категорию «веб» и видит лишние услуги. Найди причину, исправь и подготовь описание для ревью.</p></div></header>
    <div class="academy-program">
      <section>
        <article class="academy-module project-step">
          <h3>Воспроизведение и ветка</h3>
          <p>Скачай учебный репозиторий с исходным кодом, историей и тестами. Открой терминал в папке скачивания.</p>
          <div class="row"><a class="btn sm ghost" href="${WORKSHOP_ASSETS}service-filters.bundle" download>Скачать Git-репозиторий</a>
          <a href="${WORKSHOP_ASSETS}README.md" target="_blank" rel="noopener">Инструкция ↗</a></div>
          ${md("```bash\ngit clone -b main ./service-filters.bundle service-filters\ncd service-filters\ngit switch -c fix/catalog-filters\nnode --test checks.mjs\n```")}
          <p>Исходные тесты воспроизводят ошибку. После правки посмотри <code>git diff</code> и сохрани отдельный коммит.</p>
        </article>
        <article class="academy-module project-step">
          <h3>Исправление и проверка</h3>
          <p>Поиск и категория должны работать вместе. Пустая строка сохраняет выбранную категорию, регистр и пробелы по краям не меняют результат.</p>
          <p>${state.check ? `Последняя проверка текущего кода: ${Number(state.check.passed) || 0} из ${Number(state.check.total) || 0}.` : "Текущий код ждёт проверки."}</p>
          <button class="btn sm" type="button" data-ex="${WORKSHOP_EXERCISE}">Открыть задачу в лаборатории</button>
        </article>
      </section>
      <aside class="academy-outcomes">
        <h3>Черновик Pull Request</h3>
        <p>Учебная проверка оценивает описание и результаты лаборатории. Черновик сохраняется в аккаунте ZERO/STACK.</p>
        <p role="status" tabindex="-1" id="workshopStatus">${esc(status)}</p>
        <form class="project-portfolio" id="workshopDraft">
          <label>Рабочая ветка<input name="branch" value="${esc(state.branch || "")}" maxlength="80" placeholder="fix/catalog-filters" spellcheck="false"></label>
          <label>Как воспроизвести<textarea name="problem" rows="2" maxlength="500">${esc(state.problem || "")}</textarea></label>
          <label>Что исправлено<textarea name="changes" rows="2" maxlength="500">${esc(state.changes || "")}</textarea></label>
          <label>Как проверено<textarea name="verification" rows="2" maxlength="500">${esc(state.verification || "")}</textarea></label>
          <div class="row"><button class="btn sm" type="submit">Запустить учебное ревью</button>
           <button class="btn sm ghost" id="workshopComplete" type="button" ${state.stage !== "ready" ? "hidden" : ""}>Завершить задачу</button></div>
        </form>
        ${state.stage === "changes" && Array.isArray(latest?.issues) ? `<h3>Замечания</h3><ul>${latest.issues.map(issue => `<li>${esc(issue)}</li>`).join("")}</ul>` : ""}
        ${history.length ? `<h3>История</h3><ol>${history.slice().reverse().map(entry => `<li>${esc(time.format(entry.at))} · ${esc(workshopStates[entry.stage])}</li>`).join("")}</ol>` : ""}
      </aside>
    </div>`;

  const form = $("#workshopDraft", root);
  form.addEventListener("input", event => {
    state[event.target.name] = event.target.value;
    state.stage = "draft";
    $("#workshopStatus", root).textContent = workshopStates.draft;
    $("#workshopComplete", root).hidden = true;
    Store.save(WORKSHOP_DOCUMENT);
  });
  const saveReview = (stage, issues = []) => {
    state.stage = stage;
    state.history = [...history, { stage, issues, at: Date.now() }].slice(-12);
    Store.save(WORKSHOP_DOCUMENT);
    renderWorkshop(root);
    $("#workshopStatus", root).focus();
  };
  form.addEventListener("submit", event => {
    event.preventDefault();
    state.branch = (state.branch || "").trim();
    const issues = workshopReview(state);
    saveReview(issues.length ? "changes" : "ready", issues);
  });
  $("#workshopComplete", root).addEventListener("click", () => {
    if (state.stage === "ready" && workshopReview(state).length === 0) saveReview("complete");
  });
}
