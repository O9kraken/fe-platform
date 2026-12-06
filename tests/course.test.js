import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import test from "node:test";

test("курс сохраняет идентификаторы, рабочие ссылки и форматы лаборатории", () => {
  const context = vm.createContext({});
  const scripts = ["data-weeks", "data-ex", "lessons-extra", "quiz-extra", "data-ex-backend", "data-ex-more", "interview-practice"];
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
});
