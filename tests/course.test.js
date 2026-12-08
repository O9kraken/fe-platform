import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import test from "node:test";

test("курс сохраняет идентификаторы, рабочие ссылки и форматы лаборатории", () => {
  const context = vm.createContext({});
  const scripts = ["data-weeks", "data-ex", "lessons-extra", "quiz-extra", "data-ex-backend", "data-ex-more", "interview-practice", "academy-data"];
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
  LES.web.learn.forEach((_,i)=>{state.c[`web_l${i}`]=true;});
  assert.equal(nextStudyStep(TRACKS.frontend.ids,state,LES,exercises,counts).section,"project");
  state.c.js1_l0=state.c.js4_l0=true;
  assert.equal(nextStudyStep(TRACKS.frontend.ids,state,LES,exercises,counts).ex.id,"w1e1");
  const beginner=ACADEMY_COURSES.find(course=>course.id==="web-start");
  assert.equal(academyProgress(beginner,state,counts,exercises).done,5);
  assert.ok(EX.some(exercise=>exercise.id==="web-first-page" && exercise.optional));
});
