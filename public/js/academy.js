let selectedAcademyCourse = null;
const academyFilters = {query:"", category:"", level:"", status:""};
const academyStatusNames = {new:"Не начат",started:"В процессе",complete:"Завершён"};
const academyHref = (course, lesson) => `#course/${course.id}${lesson ? `/${lesson}` : ""}`;

function renderAcademy() {
  const root = $("#tab-courses");
  if (selectedAcademyCourse) {
    renderAcademyProgram(root, selectedAcademyCourse);
    return;
  }
  const filter = (name,label,values,empty) => {
    const options = Object.entries(values).map(([id,title])=>`<option value="${id}" ${academyFilters[name]===id?"selected":""}>${esc(title)}</option>`);
    return `<label>${label}<select name="${name}"><option value="">${empty}</option>${options.join("")}</select></label>`;
  };
  root.innerHTML = `
    <header class="academy-intro"><div><h2>Курсы веб-разработки</h2><p>Выбери технологию или продолжи профессиональный маршрут. Отметки общих уроков засчитываются в обоих форматах.</p></div>
      <div class="row"><button class="btn ghost" data-tab="route">Мой маршрут</button><a class="btn ghost" href="#learning-map">Карта обучения</a></div></header>
    <form class="academy-filters" aria-label="Фильтры курсов">
      <label>Поиск курса<input type="search" name="query" value="${esc(academyFilters.query)}" placeholder="Например, Git или React" maxlength="100"></label>
      ${filter("category","Категория",ACADEMY_CATEGORIES,"Все категории")}
      ${filter("level","Уровень",ACADEMY_LEVELS,"Любой уровень")}
      ${filter("status","Прогресс",academyStatusNames,"Весь прогресс")}
    </form>
    <p class="hint academy-count" role="status" id="academyCount"></p><div class="academy-grid" id="academyGrid"></div>`;
  const form = $(".academy-filters",root);
  form.addEventListener("submit",event=>event.preventDefault());
  form.addEventListener("input",event=>{
    academyFilters[event.target.name] = event.target.value;
    renderAcademyCards();
  });
  renderAcademyCards();
}

function renderAcademyCards() {
  const words = academyFilters.query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  const items = ACADEMY_COURSES.map(course=>({course,...academyProgress(course,S,wp,exOf)})).filter(({course,status})=>{
    const text = [course.title,course.about,...academyLessons(course).map(id=>LES[id].t)].join(" ").toLowerCase();
    return (!academyFilters.category || academyFilters.category === course.category) &&
      (!academyFilters.level || academyFilters.level === course.level) &&
      (!academyFilters.status || academyFilters.status === status) && words.every(word=>text.includes(word));
  });
  $("#academyCount").textContent = `Найдено: ${items.length}`;
  $("#academyGrid").innerHTML = items.length ? items.map(({course,percent,status,tasks})=>{
    const ids = academyLessons(course);
    const inTrack = ids.filter(id=>trackIds().includes(id)).length;
    const routeNote = inTrack === ids.length ? "В твоём маршруте" : inTrack ? `${inTrack} из ${ids.length} уроков в маршруте` : "Дополнительный курс";
    return `<article class="academy-card">
      <div class="academy-card-top"><span class="academy-mark" aria-hidden="true">${esc(course.mark)}</span><span>${esc(ACADEMY_CATEGORIES[course.category])} · ${esc(ACADEMY_LEVELS[course.level])}</span></div>
      <h3>${esc(course.title)}</h3><p>${esc(course.about)}</p>
      <dl class="academy-facts"><div><dt>Время</dt><dd>${course.hours.join("–")} ч</dd></div><div><dt>Модули</dt><dd>${course.modules.length}</dd></div><div><dt>Уроки</dt><dd>${ids.length}</dd></div><div><dt>Задачи</dt><dd>${tasks}</dd></div></dl>
      <div class="academy-progress"><progress value="${percent}" max="100" aria-label="Прогресс курса ${esc(course.title)}"></progress><span>${percent}%</span></div>
      <div class="academy-card-foot"><span class="hint">${routeNote}</span><a class="btn sm ghost" href="${academyHref(course)}">${status === "started" ? "Продолжить курс" : "Открыть программу"}<span class="sr-only"> ${esc(course.title)}</span></a></div>
    </article>`;
  }).join("") : '<p class="hint">Курсы не найдены. Измени поиск или фильтры.</p>';
}

function renderAcademyProgram(root, course) {
  const ids = academyLessons(course);
  const start = nextStudyStep(ids,S,LES,exOf,wp)?.id || ids[0];
  const progress = academyProgress(course,S,wp,exOf);
  const project = LES[course.project];
  const projectBrief = typeof projectSectionEnabled !== "undefined" && projectSectionEnabled && projectForLesson(project.id);
  root.innerHTML = `
    <a class="academy-back" href="#courses">← Все курсы</a>
    <header class="academy-intro"><div><p class="hint">${esc(ACADEMY_CATEGORIES[course.category])} · ${esc(ACADEMY_LEVELS[course.level])} · ${course.hours.join("–")} ч</p>
      <h2 tabindex="-1">${esc(course.title)}</h2><p>${esc(course.about)}</p></div>
      <a class="btn cta" href="${academyHref(course,start)}">${progress.status === "new" ? "Начать курс" : progress.status === "complete" ? "Повторить курс" : "Продолжить курс"}</a></header>
    <div class="academy-progress"><progress value="${progress.percent}" max="100" aria-label="Прогресс курса"></progress><span>${progress.done} из ${progress.total} шагов</span></div>
    <div class="academy-program">
      <section><h3>Программа</h3>${course.modules.map(([name,lessons])=>`<div class="academy-module"><h4>${esc(name)}</h4><ol>${lessons.map(id=>{
        const p = wp(id);
        return `<li><a href="${academyHref(course,id)}">${esc(LES[id].t)}</a><span>${p.d === p.t ? "Пройден" : p.d ? `${p.d} из ${p.t}` : "Не начат"}</span></li>`;
      }).join("")}</ol></div>`).join("")}</section>
      <aside class="academy-outcomes"><h3>Что получится</h3><ul>${course.outcomes.map(outcome=>`<li>${esc(outcome)}</li>`).join("")}</ul>
        ${course.needs.length ? `<h3>Перед курсом</h3><ul>${course.needs.map(id=>{ const prev=academyCourse(id); return `<li><a href="${academyHref(prev)}">${esc(prev.title)}</a></li>`; }).join("")}</ul>` : ""}
        <h3>Итоговый проект</h3><p>${esc(project.do)}</p><p><strong>Как проверить:</strong> ${esc(project.check)}</p>
        ${projectBrief ? `<a href="${projectHref(projectBrief)}">Открыть постановку и этапы</a>` : `<a href="${academyHref(course,project.id)}">Открыть урок с проектом</a>`}
      </aside>
    </div>`;
}
