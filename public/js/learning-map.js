const LEARNING_PHASES = [
  ["Основы веб-разработки", ["web-start", "html-css", "javascript"]],
  ["Разработка приложений", ["react", "node-api", "postgres"]],
  ["Проектирование и выпуск", ["next", "server-design", "delivery", "integrated-app"]],
  ["Подготовка к работе", ["job-start"]],
];

const learningMapHref = track => `#learning-map${track ? `/${track}` : ""}`;

function learningPhases(track, next) {
  const route = new Set(track.ids);
  return LEARNING_PHASES.map(([title, ids]) => ({ title, courses: ids.map(id => {
    const course = academyCourse(id);
    const required = academyLessons(course).filter(lesson => route.has(lesson));
    const checkpoint = required.includes(course.project) ? course.project : required.at(-1);
    return { course, required, checkpoint, current: Boolean(next && required.includes(next.id)) };
  }) }));
}

function renderLearningMap() {
  const root = $("#tab-learning-map");
  const active = trackKey();
  const selected = LEARNING_MAP_HASH.exec(location.hash)?.[1] || active;
  const track = TRACKS[selected];
  const next = nextStudyStep(track.ids, S, LES, exOf, wp);
  const phases = learningPhases(track, next);
  const additional = phases.flatMap(phase => phase.courses.filter(entry => !entry.required.length));
  const finished = track.ids.filter(id => { const progress = wp(id); return progress.d === progress.t; }).length;
  const link = next && academyHref(academyLessonCourse(next.id), next.id);

  root.innerHTML = `
    <header class="academy-intro"><div><h2 tabindex="-1">Маршрут ${esc(track.name)}</h2><p>${esc(track.sub)}</p></div>
      <a class="btn ghost" href="#courses">Каталог курсов</a></header>
    <nav class="learning-tracks" aria-label="Направления обучения">
      ${Object.entries(TRACKS).map(([id, option]) => `<a class="btn ghost sm" href="${learningMapHref(id)}" ${id === selected ? 'aria-current="page"' : ""}>${esc(option.name)}${id === active ? '<span class="sr-only"> · твоё направление</span>' : ""}</a>`).join("")}
    </nav>
    ${selected === active ? "" : `<p class="hint">Просмотр маршрута ${esc(track.name)}. Твоё направление — ${esc(TRACKS[active].name)}.</p>`}
    <div class="learning-next">
      <div><h3>${next ? "Следующий шаг" : "Маршрут завершён"}</h3>
      ${next ? `<p>${esc(LES[next.id].t)} · ${esc(next.label)}</p>` : ""}</div>
      ${next ? `<a class="btn cta" href="${link}">Открыть урок</a>` : '<a class="btn cta" href="#projects">Открыть проекты</a>'}
    </div>
    <div class="academy-progress"><progress value="${finished}" max="${track.ids.length}" aria-label="Пройденные уроки направления"></progress><span>${finished} из ${track.ids.length} уроков</span></div>
    <p class="hint learning-legend">Обязательные уроки засчитываются в маршрут. Дополнительные можно открывать в любом порядке.</p>
    <ol class="learning-phases" role="list">${phases.map(({ title, courses }) => `<li>
      <h3>${esc(title)}</h3><div class="learning-courses">${courses.filter(entry => entry.required.length).map(renderMapCourse).join("")}</div>
    </li>`).join("")}</ol>
    ${additional.length ? `<section class="learning-additional"><h3>Дополнительные направления</h3>
      <div class="learning-courses">${additional.map(renderMapCourse).join("")}</div></section>` : ""}`;
}

function renderMapCourse({course, required, checkpoint, current}) {
  const requiredIds = new Set(required);
  const ids = academyLessons(course);
  const statusIds = required.length ? required : ids;
  const progress = statusIds.map(id => wp(id));
  const finished = progress.filter(lesson => lesson.d === lesson.t).length;
  const started = progress.some(lesson => lesson.d > 0);
  const status = finished === statusIds.length ? "Завершён" : started ? "В процессе" : "Предстоит";
  const project = checkpoint && projectForLesson(checkpoint);
  const projectSteps = project && projectProgress(project, Store.get(projectDocument(project)));
  const checkpointPassed = checkpoint && S.c[`${checkpoint}_do`] && S.c[`${checkpoint}_ck`];

  return `<details class="learning-course${current ? " is-current" : ""}" ${current ? "open" : ""}>
    <summary><span><strong>${esc(course.title)}</strong><small>${required.length ? `${finished} из ${required.length} обязательных уроков` : "Дополнительный курс"}</small></span>
      <span class="learning-status">${current ? "Текущий курс" : status}</span></summary>
    <div class="learning-course-body">
      ${course.needs.length ? `<p class="hint">Перед курсом пригодятся ${course.needs.map(id => {
        const dependency = academyCourse(id);
        return `<a href="${academyHref(dependency)}">${esc(dependency.title)}</a>`;
      }).join(", ")}.</p>` : ""}
      <ul class="learning-lessons">${ids.map(id => {
        const lesson = wp(id);
        const core = requiredIds.has(id);
        const state = lesson.d === lesson.t ? "Пройден" : lesson.d ? "В процессе" : "Предстоит";
        return `<li><a href="${academyHref(course,id)}">${esc(LES[id].t)}</a><span>${core ? state : `Дополнительно · ${state}`}</span></li>`;
      }).join("")}</ul>
      ${checkpoint ? `<div class="learning-checkpoint"><h4>Контрольная точка</h4>
        <p>${esc(LES[checkpoint].check)}</p>
        <a href="${academyHref(course,checkpoint)}">${checkpointPassed ? "Отмечена в уроке" : "Урок с контрольной точкой"}</a>
        ${project ? `<p><a href="${projectHref(project)}">${esc(project.title)}</a> · ${projectSteps.done} из ${projectSteps.total} этапов</p>` : ""}</div>` : ""}
      <a class="btn ghost sm" href="${academyHref(course)}">Программа курса<span class="sr-only"> ${esc(course.title)}</span></a>
    </div>
  </details>`;
}
