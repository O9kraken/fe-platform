let selectedProject = null;
const projectFilters = { query: "", category: "", status: "" };
const projectHref = project => `#project/${project.id}`;
const projectDocument = project => `project-${project.id}`;

function safeProjectUrl(value) {
  if (typeof value !== "string" || value.length > 500) return "";
  try {
    const url = new URL(value);
    return ["http:", "https:"].includes(url.protocol) && !url.username && !url.password && url.href.length <= 500 ? url.href : "";
  } catch {
    return "";
  }
}

function renderProjects() {
  const root = $("#tab-projects");
  if (location.hash === "#workshop" && typeof renderWorkshop === "function") {
    renderWorkshop(root);
    return;
  }
  if (selectedProject) {
    renderProjectDetails(root, selectedProject);
    return;
  }

  const options = (values, selected) => Object.entries(values).map(([id, title]) =>
    `<option value="${id}" ${id === selected ? "selected" : ""}>${esc(title)}</option>`).join("");
  root.innerHTML = `
    <header class="academy-intro"><div><h2 tabindex="-1">Учебные проекты</h2>
      <p>Выбери постановку, проходи этапы и проверяй результат по критериям приёмки.</p></div>
      ${typeof renderWorkshop === "function" ? '<a class="btn ghost" href="#workshop">Работа в команде</a>' : ""}</header>
    <form class="academy-filters project-filters" aria-label="Фильтры проектов">
      <label>Поиск проекта<input type="search" name="query" value="${esc(projectFilters.query)}" maxlength="100"></label>
      <label>Направление<select name="category"><option value="">Все направления</option>${options({frontend:"Frontend",backend:"Backend",fullstack:"Fullstack"}, projectFilters.category)}</select></label>
      <label>Прогресс<select name="status"><option value="">Весь прогресс</option>${options(academyStatusNames, projectFilters.status)}</select></label>
    </form>
    <p class="hint academy-count" id="projectCount" role="status"></p><div id="projectGrid" class="academy-grid"></div>`;
  const form = $("form", root);
  form.addEventListener("submit", event => event.preventDefault());
  form.addEventListener("input", event => {
    projectFilters[event.target.name] = event.target.value;
    renderProjectCards();
  });
  renderProjectCards();
}

function renderProjectCards() {
  const terms = projectFilters.query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const matches = ACADEMY_PROJECTS.map(project => ({ project, ...projectProgress(project, Store.get(projectDocument(project))) }))
    .filter(({ project, status }) => {
      const text = `${project.title} ${project.stack} ${project.brief}`.toLowerCase();
      return terms.every(term => text.includes(term)) && (!projectFilters.category || project.category === projectFilters.category)
        && (!projectFilters.status || status === projectFilters.status);
    });

  $("#projectCount").textContent = `Найдено: ${matches.length}`;
  $("#projectGrid").innerHTML = matches.map(({ project, done, total, status }) => `<article class="academy-card">
    <p>${esc(ACADEMY_CATEGORIES[project.category])} · ${esc(ACADEMY_LEVELS[project.level])} · ${esc(project.stack)}</p>
    <h3>${esc(project.title)}</h3><p>${esc(project.brief)}</p>
    <div class="academy-progress"><progress value="${done}" max="${total}" aria-label="Этапы проекта ${esc(project.title)}"></progress><span>${done} из ${total}</span></div>
    <div class="academy-card-foot"><span class="hint">${esc(academyStatusNames[status])}</span>
      <a class="btn sm ghost" href="${projectHref(project)}">Открыть проект<span class="sr-only"> ${esc(project.title)}</span></a></div>
    </article>`).join("") || '<p class="hint">Проекты по этим условиям не найдены.</p>';
}

function renderProjectDetails(root, project) {
  const key = projectDocument(project);
  const state = Store.get(key);
  const lesson = LES[project.lesson];
  const lessonUrl = academyHref(academyLessonCourse(lesson.id), lesson.id);
  root.innerHTML = `
    <a class="academy-back" href="#projects">← Все проекты</a>
    <header class="academy-intro"><div>
      <p>${esc(ACADEMY_CATEGORIES[project.category])} · ${esc(ACADEMY_LEVELS[project.level])} · ${esc(project.stack)}</p>
      <h2 tabindex="-1">${esc(project.title)}</h2><p>${esc(project.brief)}</p></div>
      ${project.demo ? `<a class="btn cta" href="${esc(project.demo)}" target="_blank" rel="noopener">Посмотреть пример ↗</a>` : ""}
    </header>
    <div class="academy-progress"><progress id="projectProgress" aria-label="Выполненные этапы"></progress><span id="projectSummary" role="status"></span></div>
    <div class="academy-program">
      <section><h3>Этапы и приёмка</h3>${project.steps.map(([id, title, action, acceptance]) => `<article class="academy-module project-step">
        <h4><label class="ck"><input type="checkbox" data-project-step="${id}" ${state[id] === true ? "checked" : ""}><span>${esc(title)}</span></label></h4>
        <p>${esc(action)}</p><p><strong>Критерий приёмки.</strong> ${esc(acceptance)}</p>
      </article>`).join("")}</section>
      <aside class="academy-outcomes">
        <h3>С чего начать</h3><p><a href="${lessonUrl}">${esc(lesson.t)}</a></p>
        ${S.c[`${lesson.id}_do`] && S.c[`${lesson.id}_ck`] ? '<p class="hint">Проект уже отмечен в уроке.</p>' : ""}
        <ul>${project.lessons.map(id => `<li><a href="${academyHref(academyLessonCourse(id), id)}">${esc(LES[id].t)}</a></li>`).join("")}</ul>
        <h3>Архитектура</h3><p>${esc(project.architecture)}</p>
        <h3>Публикация</h3><p>${esc(project.release)}</p>
        <form class="project-portfolio">
          <label>Ссылка на своё демо или репозиторий<input type="url" name="url" value="${esc(safeProjectUrl(state.url))}" maxlength="500" placeholder="https://…"></label>
          <div class="row"><button class="btn sm ghost" type="submit">Сохранить ссылку</button><a id="projectSavedUrl" target="_blank" rel="noopener noreferrer" hidden>Открыть ↗</a></div>
          <p class="hint" id="projectUrlStatus" role="status"></p>
        </form>
      </aside>
    </div>`;

  const progress = $("#projectProgress", root), summary = $("#projectSummary", root);
  const updateProgress = () => {
    const { done, total } = projectProgress(project, state);
    progress.max = total;
    progress.value = done;
    summary.textContent = `${done} из ${total} этапов`;
  };
  updateProgress();
  $$("[data-project-step]", root).forEach(input => input.addEventListener("change", () => {
    state[input.dataset.projectStep] = input.checked;
    Store.save(key);
    updateProgress();
  }));

  const form = $(".project-portfolio", root), link = $("#projectSavedUrl", root), feedback = $("#projectUrlStatus", root);
  const updateLink = () => {
    const href = safeProjectUrl(state.url);
    if (href) link.href = href;
    else link.removeAttribute("href");
    link.hidden = !href;
  };
  updateLink();
  form.addEventListener("submit", event => {
    event.preventDefault();
    const value = form.elements.url.value.trim();
    const href = safeProjectUrl(value);
    if (value && !href) {
      feedback.textContent = "Введи ссылку с http:// или https:// без логина и пароля.";
      return;
    }
    state.url = href;
    Store.save(key);
    updateLink();
    feedback.textContent = href ? "Ссылка добавлена к проекту." : "Ссылка убрана из проекта.";
  });
}
