import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import test from "node:test";

test("курс сохраняет идентификаторы, рабочие ссылки и форматы лаборатории", () => {
  const context = vm.createContext({});
  const scripts = ["data-weeks", "data-ex", "lessons-extra", "quiz-extra", "data-ex-backend", "data-ex-more", "interview-practice", "academy-data", "visuals", "projects-data", "learning-map"];
  for (const script of scripts) {
    const url = new URL(`../public/js/${script}.js`, import.meta.url);
    vm.runInContext(readFileSync(url, "utf8"), context, { filename: url.pathname });
  }
  const { LESSONS, TRACKS, EX, interviewLevel } = vm.runInContext("({ LESSONS, TRACKS, EX, interviewLevel })", context);
  const ids = new Set(LESSONS.map(lesson => lesson.id));
  assert.equal(ids.size, LESSONS.length);
  for (const track of Object.values(TRACKS)) assert.ok(track.ids.every(id => ids.has(id)));
  for (const lesson of LESSONS) {
    const text = readFileSync(new URL(`../public/lessons/${lesson.id}.md`, import.meta.url), "utf8");
    const sections = [...text.matchAll(/^@@\s+(\d+)/gm)].map(match => Number(match[1]));
    assert.equal(new Set(sections).size, lesson.learn.length, lesson.id);
    assert.ok(lesson.quiz.every(question => Number.isInteger(question.a)), lesson.id);
    assert.ok(["Junior","Middle","Senior"].includes(interviewLevel(lesson.id)), lesson.id);
  }
  assert.equal(new Set(EX.map(exercise => exercise.id)).size, EX.length);
  for (const mode of ["web", "js", "ts", "react", "api", "sql"]) {
    assert.ok(EX.some(exercise => exercise.mode === mode && exercise.sol), mode);
  }
  const {ACADEMY_COURSES,academyLessons,academyProgress,nextStudyStep,LES}=vm.runInContext("({ACADEMY_COURSES,academyLessons,academyProgress,nextStudyStep,LES})",context);
  assert.equal(new Set(ACADEMY_COURSES.map(course=>course.id)).size,ACADEMY_COURSES.length);
  assert.deepEqual(new Set(ACADEMY_COURSES.flatMap(academyLessons)),ids,"каталог покрывает весь корпус уроков");
  for(const course of ACADEMY_COURSES){
    assert.ok(academyLessons(course).includes(course.project),course.id);
    assert.ok(course.needs.every(id=>ACADEMY_COURSES.find(item=>item.id===id)),course.id);
  }
  const exercises=id=>EX.filter(exercise=>exercise.l===id);
  const state={c:{},ex:{}};
  const counts=(id,s)=>({d:LES[id].learn.filter((_,i)=>s.c[`${id}_l${i}`]).length,t:LES[id].learn.length+2});
  const start=nextStudyStep(TRACKS.frontend.ids,state,LES,exercises,counts);
  assert.equal(start.id,"web");
  assert.equal(start.section,"topic");
  assert.equal(start.topic,0);
  const learningPhases = vm.runInContext("learningPhases", context);
  for (const [direction, track] of Object.entries(TRACKS)) {
    const map = learningPhases(track, { id: "web" }).flatMap(phase => phase.courses);
    const required = map.flatMap(entry => entry.required);
    assert.deepEqual(new Set(required), new Set(track.ids), direction);
    assert.equal(new Set(required).size, required.length, direction);
    assert.equal(new Set(map.map(entry => entry.course.id)).size, ACADEMY_COURSES.length);
    assert.equal(map.filter(entry => entry.current).length, 1, direction);
    assert.ok(map.every(entry => !entry.required.length || entry.required.includes(entry.checkpoint)), direction);
    const interview = map.find(entry => entry.course.id === "job-start");
    assert.equal(interview.checkpoint, track.ids.at(-1), direction);
  }
  LES.web.learn.forEach((_,i)=>{state.c[`web_l${i}`]=true;});
  assert.equal(nextStudyStep(TRACKS.frontend.ids,state,LES,exercises,counts).section,"project");
  state.c.js1_l0=state.c.js4_l0=true;
  assert.equal(nextStudyStep(TRACKS.frontend.ids,state,LES,exercises,counts).ex.id,"w1e1");
  const beginner=ACADEMY_COURSES.find(course=>course.id==="web-start");
  assert.equal(academyProgress(beginner,state,counts,exercises).done,5);
  assert.ok(EX.some(exercise=>exercise.id==="web-first-page" && exercise.optional));
  const { VIZ, VIZ_FOR, VIZ_TOPIC } = vm.runInContext("({ VIZ, VIZ_FOR, VIZ_TOPIC })", context);
  for (const [lessonId, topics] of Object.entries(VIZ_TOPIC)) {
    for (const [topic, visual] of Object.entries(topics)) {
      assert.ok(LES[lessonId].learn[topic] && VIZ[visual] && VIZ_FOR[lessonId].includes(visual), `${lessonId}/${topic}`);
    }
  }
  for (const exercise of EX.filter(item=>item.topic !== undefined)) {
    assert.ok(LES[exercise.l].learn[exercise.topic], exercise.id);
  }
  for (const id of ["html-contact-repair", "css-card-spacing", "w5e2", "css-service-grid", "w9e2", "js-quote-quantity", "js-quote-total", "js-quote-events", "js-service-delegation", "js-quote-fetch", "workshop-service-filter", "ts-catalog-price", "react-estimate-state", "next-public-sitemap"]) {
    const exercise = EX.find(item => item.id === id);
    assert.ok(exercise?.sol && exercise.tests.length);
    for (const [, body] of exercise.tests) assert.doesNotThrow(() => new vm.Script(`(async () => {\n${body}\n})`), id);
  }
  const sitemap = EX.find(exercise => exercise.id === "next-public-sitemap");
  const runSitemap = script => Array.from(sitemap.tests, ([, body]) => Boolean(vm.runInNewContext(`${script}\n(() => {${body}})()`,{URL})));
  assert.deepEqual(runSitemap(sitemap.files.js),[true,false,false,false]);
  assert.ok(runSitemap(sitemap.sol.js).every(Boolean));
  const { ACADEMY_PROJECTS, projectProgress } = vm.runInContext("({ ACADEMY_PROJECTS, projectProgress })", context);
  assert.equal(new Set(ACADEMY_PROJECTS.map(project => project.id)).size, ACADEMY_PROJECTS.length);
  for (const project of ACADEMY_PROJECTS) {
    assert.ok(ids.has(project.lesson) && project.lessons.every(id => ids.has(id)), project.id);
    assert.equal(new Set(project.steps.map(([id]) => id)).size, project.steps.length);
    assert.ok(project.steps.every(step => step.length === 4 && step.every(Boolean)), project.id);
  }
  const project = ACADEMY_PROJECTS[0];
  const firstStep = project.steps[0][0];
  assert.equal(projectProgress(project, { obsolete: true, [firstStep]: "true" }).done, 0);
  assert.equal(projectProgress(project, { [firstStep]: true }).status, "started");
  assert.equal(projectProgress(project, Object.fromEntries(project.steps.map(([id]) => [id, true]))).status, "complete");
});

test("учебный терминал различает текущую, соседнюю и вложенную папки", () => {
  const source = readFileSync(new URL("../public/js/visuals.js", import.meta.url), "utf8");
  const run = vm.runInNewContext(`${source}\nrunTrainingCommand`);
  const project = {folder:"", folders:["week-01", "week-02"]};
  assert.equal(run(project,"pwd"), "/web-learning");
  assert.equal(run(project,"ls"), "week-01\nweek-02");
  assert.match(run(project,"cd week-03"), /не найдена/);
  assert.equal(project.folder, "");
  run(project,"cd week-01");
  assert.equal(run(project,"pwd"), "/web-learning/week-01");
  assert.equal(run(project,"ls"), "notes.md");
  run(project,"mkdir assets");
  assert.match(run(project,"mkdir assets"), /уже есть/);
  assert.equal(run(project,"ls"), "assets\nnotes.md");
  assert.match(run(project,"cd ../week-02"), /одно имя папки/);
  assert.match(run(project,"rm notes.md"), /Доступны pwd/);
  run(project,"cd ..");
  run(project,"cd ..");
  assert.equal(run(project,"pwd"), "/web-learning");
  assert.equal(run(project,"ls"), "week-01\nweek-02");
});

test("позиция чтения заносится отдельно для каждого урока", () => {
  const source = readFileSync(new URL("../public/js/reader.js", import.meta.url), "utf8");
  const settings = { places: {
    js5: { anchor: "sec-practice", offset: 48, expanded: false },
    js6: { anchor: "topic-2", offset: 24, expanded: true },
    web: { anchor: "#third-party", offset: 5 },
  } };
  const read = vm.runInNewContext(`${source}\nreadingBookmark`, { Store: { get: () => settings } });
  assert.equal(read("js5").anchor, "sec-practice");
  assert.equal(read("js6").expanded, true);
  assert.equal(read("web"), null);
  assert.equal(read("html1"), null);
});

test("учебное ревью требует рабочую ветку, описание и проверенный код", () => {
  const source = readFileSync(new URL("../public/js/workshop.js", import.meta.url), "utf8");
  const review = vm.runInNewContext(`${source}\nworkshopReview`);
  const draft = { branch: "fix/catalog-filters", problem: "Поиск и категория дают лишнюю карточку", changes: "Объединил фильтры через И", verification: "Четыре теста" };
  assert.equal(review({}).length, 5);
  assert.equal(review({ ...draft, check: { passed: 3, total: 4 } }).length, 1);
  assert.equal(review({ ...draft, branch: "main", check: { passed: 4, total: 4 } }).length, 1);
  assert.equal(review({ ...draft, check: { passed: 4, total: 4 } }).length, 0);
});
