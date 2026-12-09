import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";
import test from "node:test";
import initSqlJs from "sql.js";

test("SQL-лаборатория сравнивает остатки до и после отката",async()=>{
  const SQL=await initSqlJs();
  const context=vm.createContext({EX:[],ensureSql:async()=>SQL});
  const exercises=readFileSync(new URL("../public/js/data-ex-backend.js",import.meta.url),"utf8");
  vm.runInContext(exercises,context);
  const app=readFileSync(new URL("../public/js/app.js",import.meta.url),"utf8");
  vm.runInContext(app.slice(app.indexOf("async function execSql("),app.indexOf("/* run tests in a hidden frame")),context);
  const exercise=context.EX.find(item=>item.id==="sql-transfer-rollback");
  const check=async files=>Array.from((await context.checkSql(exercise,files)).res,item=>item.ok);
  assert.deepEqual(await check(exercise.files),[false,false,false,false]);
  assert.deepEqual(await check(exercise.sol),[true,true,true,true]);
  assert.deepEqual(await check({sql:exercise.sol.sql.replace("ROLLBACK;","COMMIT;")}),[false,true,false,false]);
  assert.deepEqual(await check({sql:exercise.sol.sql.replace("BEGIN;","BEGIN TRANSACTION;").replace("ROLLBACK;","ROLLBACK TRANSACTION;")}),[true,true,true,true]);
});
