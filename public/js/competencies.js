const COMPETENCY_HASH = /^#competency\/([a-z][a-z0-9-]{0,47})(?:\/vacancy\/([1-9]\d{0,18}))?$/;
const competencyHref = (slug, vacancyId) => `#competency/${encodeURIComponent(slug)}${vacancyId ? `/vacancy/${encodeURIComponent(vacancyId)}` : ""}`;

Career.views.ready = async function renderCompetencies() {
  const {node, hint, status, errorMsg, btn, group} = Career;
  const root = $("#readyCompetencies");
  const direction = trackKey();
  const match = COMPETENCY_HASH.exec(location.hash);
  const loading = status("Загружаю карту компетенций…");
  root.replaceChildren(loading);
  try {
    const data = await api("GET",`/api/assessment/competencies?direction=${direction}`);
    if(root.firstChild !== loading || view !== "ready") return;
    const bySlug = new Map(data.skills.map(skill => [skill.slug,skill]));
    if(match){
      const selected = bySlug.get(match[1]);
      root.replaceChildren(
        node("a",{href:"#ready",className:"academy-back"},"← Карта компетенций"),
        selected ? competencyCard(selected, match[2]) : errorMsg("Навык не найден."),
      );
      root.querySelector("h3")?.focus({preventScroll:true});
      return;
    }
    const core = data.core.map(slug=>bySlug.get(slug)).filter(Boolean);
    const checked = core.filter(skill=>skill.result).length;
    const extras = data.skills.filter(skill=>!data.core.includes(skill.slug));
    root.replaceChildren(node("h3",{},"Карта компетенций"),
      hint(`${TRACKS[direction].name} · есть результаты тестирования по ${checked} из ${core.length} основных навыков.`),
      node("ul",{className:"competency-list"},core.map(competencySummary)),
      node("details",{},node("summary",{},"Другие технологии"),node("ul",{className:"competency-list"},extras.map(competencySummary))),
    );
  } catch(issue) {
    if(root.firstChild === loading && view === "ready") root.replaceChildren(errorMsg(issue.message),group(btn("Повторить загрузку",renderCompetencies)));
  }
};

function competencySummary(skill) {
  const {node} = Career;
  return node("li",{},node("a",{href:competencyHref(skill.slug)},skill.name),
    node("span",{className:"hint"},skill.result ? `${Number(skill.result.percent).toLocaleString("ru-RU")}% в последней проверке` : "Пока без оценки"));
}

function competencyCard(skill, vacancyId) {
  const {node, hint, group, card, btn, fmtDate, translated, levels} = Career;
  const result = skill.result;
  const lessons = [...new Set(skill.materials.map(item=>item.lessonId))].filter(id=>LES[id] && academyLessonCourse(id));
  const exercises = [...new Set(skill.materials.map(item=>item.exerciseId).filter(Boolean))].map(findEx).filter(Boolean);
  return card(node("h3",{tabindex:-1},skill.name),
    node("h4",{},"Техническая проверка"),
    result ? hint(`${Number(result.percent).toLocaleString("ru-RU")}% · ${translated(levels,result.level)} · ${fmtDate(result.completedAt)}${result.attempted == null ? "" : ` · вопросов: ${result.attempted}`} · ${result.practice ? "Тренировка" : "Тест по вакансии"}`) : hint("Результата проверки пока нет."),
    group(result && btn("Открыть отчёт",()=>Career.openAttempt(result.attemptId,skill.name)),
      vacancyId && skill.hasQuestions ? btn("Пройти тест по вакансии",()=>Career.beginAttempt(vacancyId,"Технический тест по вакансии"),"sm cta") : null),
    node("h4",{},"Тренировка по навыку"),
    competencyPracticeControls(skill),
    node("h4",{},"Материалы курса"),
    lessons.length ? node("ul",{className:"competency-list"},lessons.map(id=>{
      const progress = wp(id);
      const summary = progress.d === progress.t ? "Урок пройден" : `${progress.d} из ${progress.t} шагов`;
      return node("li",{},node("a",{href:academyHref(academyLessonCourse(id),id)},LES[id].t),node("span",{className:"hint"},summary));
    })) : hint("Для этого навыка пока нет связанного урока."),
    exercises.length ? [node("h4",{},"Практика с автопроверкой"), group(exercises.map(exercise=>
      node("button",{type:"button",className:"btn ghost sm","data-ex":exercise.id},`${exercise.t}${S.ex[exercise.id]?.passed ? " · зачтено" : ""}`)))] : null,
  );
}

function competencyPracticeControls(skill) {
  const {btn, field, group, hint, levels, select, translated} = Career;
  const pending=skill.pendingPractice;
  if(pending) return group(btn(`Продолжить тренировку · ${translated(levels,pending.level)}`,
    ()=>Career.openAttempt(pending.id,skill.name),"sm cta"));
  const options=levels.filter(([level])=>skill.practiceLevels.includes(level));
  if(!options.length) return hint("Проверенных вопросов по этому навыку пока нет.");
  const picker=select("practiceLevel",options,options[0][0]);
  return group(field("Уровень тренировки",picker),btn("Начать тренировку",()=>Career.beginPractice(skill.slug,picker.value),"sm cta"));
}
