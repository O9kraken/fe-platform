import assert from "node:assert/strict";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import test from "node:test";

test("Neon-совместимый сценарий через PostgreSQL", { skip: !process.env.TEST_DATABASE_URL }, async t => {
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
  process.env.JWT_SECRET = "separate-postgresql-test-secret";
  process.env.ALLOW_REGISTRATION = "true";
  process.env.RESUME_ENCRYPTION_KEY = Buffer.alloc(32,7).toString("base64");
  process.env.JOB_FEED_HOSTS="jobs.example";
  for (const key of ["GIGACHAT_AUTH_KEY","DEEPSEEK_API_KEY","GROQ_API_KEY","OPENROUTER_API_KEY","ANTHROPIC_API_KEY","DATABASE_ROLE_URL"]) delete process.env[key];
  const aiRequests=[];
  const model=createServer(async (req,res)=>{
    const chunks=[];
    for await (const chunk of req) chunks.push(chunk);
    aiRequests.push(JSON.parse(Buffer.concat(chunks).toString("utf8")));
    res.setHeader("Content-Type","text/event-stream");
    const body=JSON.stringify({opening:0,facts:["personalProjects"]});
    res.end(`data: ${JSON.stringify({choices:[{delta:{content:body}}]})}\n\ndata: [DONE]\n\n`);
  }).listen(0,"127.0.0.1");
  await once(model,"listening");
  t.after(()=>new Promise(resolve=>model.close(resolve)));
  process.env.AI_API_KEY="fixture-local-api";
  process.env.AI_BASE_URL=`http://127.0.0.1:${model.address().port}`;
  process.env.AI_CUSTOM_FREE="1";
  process.env.AI_LETTER_PROVIDERS="custom";
  const { migrate, pool, q } = await import("../server/db.js");
  t.after(() => pool.end());
  await q(`CREATE TABLE IF NOT EXISTS old_progress_fixture(value text PRIMARY KEY)`);
  await q(`INSERT INTO old_progress_fixture VALUES ('untouched') ON CONFLICT DO NOTHING`);
  await migrate();
  await migrate();
  assert.equal((await q("SELECT value FROM old_progress_fixture")).rows[0].value,"untouched");
  assert.equal((await q("SELECT count(*)::int AS count FROM vacancy_sources WHERE archived_at IS NOT NULL AND NOT enabled AND canonical_key=ANY($1)",
    [["frontendnoteschannel_ru","jscript_jobs","easy_frontend_tests","easy_javascript_ru","jsdevjob","job_webdev",
      "runello_rus_frontend","forfrontend","g_jobbot","frontend_jobs_vakansii","fordev"]])).rows[0].count,11);
  const { default: app } = await import("../server/app.js");
  const server = app.listen(0,"127.0.0.1");
  await once(server,"listening");
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}`;
  const username = `tester_${randomUUID().slice(0,8)}`;
  const credentials = { username,password:"postgres-fixture-only" };
  const register = await fetch(base+"/api/auth/register",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(credentials)});
  assert.equal(register.status,201);
  const { user } = await register.json();
  const cookie = register.headers.get("set-cookie").split(";")[0];
  const api = (path, method, data) => fetch(base+path,{
    method,headers:{ Cookie:cookie,"Content-Type":"application/json" },body: data === undefined ? undefined : JSON.stringify(data),
  });
  assert.equal((await api("/api/admin/sources")).status,403);
  assert.equal((await api("/api/docs/course","PUT",{ c:{ html1_l0:true } })).status,200);
  assert.deepEqual(await (await api("/api/docs/course")).json(),{ c:{ html1_l0:true } });
  assert.equal((await api("/api/candidate","PUT",{name:"Тестовый кандидат",personalProjects:"Личный проект на JavaScript",skills:["javascript"]})).status,200);
  const resumeDraftUrl="/api/candidate/resume-draft";
  const draft={text:"Личный черновик резюме\nСвязь по электронной почте",contact:"private-draft@example.test",
    includeSalary:false,projects:["first-site"],checks:["github-readme"]};
  assert.equal((await fetch(base+resumeDraftUrl)).status,401);
  assert.deepEqual(await (await api(resumeDraftUrl)).json(),{});
  assert.equal((await api(resumeDraftUrl,"PUT",{...draft,text:"я".repeat(16001)})).status,400);
  assert.equal((await api(resumeDraftUrl,"PUT",draft)).status,200);
  assert.equal((await api("/api/candidate","PUT",{name:"Тестовый кандидат",personalProjects:"Личный проект на JavaScript",skills:["javascript"]})).status,200);
  assert.deepEqual(await (await api(resumeDraftUrl)).json(),draft);
  assert.equal((await (await api("/api/candidate")).json()).profile.resumeText,null);
  const competenciesUrl="/api/assessment/competencies?direction=frontend";
  assert.equal((await fetch(base+competenciesUrl)).status,401);
  assert.equal((await api("/api/assessment/competencies?direction=invalid")).status,400);
  const competencies=await (await api(competenciesUrl)).json();
  assert.ok(competencies.core.includes("typescript"));
  assert.equal(competencies.skills.find(skill=>skill.slug==="javascript").result,null);
  assert.ok(competencies.skills.find(skill=>skill.slug==="react").materials.some(item=>item.exerciseId==="react-estimate-state"));
  const file=Buffer.from("Оригинальный тестовый текст","utf8");
  assert.equal((await api("/api/candidate/resume","PUT",{name:"resume.txt",contents:file.toString("base64")})).status,200);
  const stored=await q("SELECT content FROM candidate_resumes WHERE user_id=$1",[user.id]);
  assert.ok(!stored.rows[0].content.includes(file));
  assert.deepEqual(Buffer.from(await (await api("/api/candidate/resume")).arrayBuffer()),file);
  const vacancy = (await q("INSERT INTO vacancies(external_id,title,status) VALUES($1,'Fixture Frontend','active') RETURNING id",[randomUUID()])).rows[0];
  await q(`INSERT INTO vacancy_skills(vacancy_id,skill_id,required) SELECT $1,id,true FROM skills WHERE slug='javascript'`,[vacancy.id]);
  assert.ok((await (await api("/api/vacancies?q=Fixture")).json()).items.some(item=>item.id===vacancy.id));
  assert.equal((await api(`/api/vacancies/${vacancy.id}/saved`,"PUT",{saved:true})).status,200);
  assert.equal((await api(`/api/applications/${vacancy.id}`,"PUT",{status:"applied"})).status,409);
  assert.equal((await api(`/api/applications/${vacancy.id}`,"PUT",{status:"interested",note:"Вернуться позже"})).status,200);
  const attemptResponse=await api(`/api/assessment/vacancies/${vacancy.id}`,"POST",{});
  assert.equal(attemptResponse.status,200);
  const attempt=await attemptResponse.json();
  assert.ok(attempt.questions.some(question=>Boolean(question.starter)));
  assert.ok(attempt.questions.every(question=>!("expected" in question) && !("grader" in question)));
  assert.equal((await (await api(`/api/assessment/vacancies/${vacancy.id}`,"POST",{})).json()).id,attempt.id);
  for (const question of attempt.questions) {
    const body=question.starter ? {questionId:question.id,code:"function solution(items) { return [...new Set(items)]; }"}
      : {questionId:question.id,option:0};
    assert.equal((await api(`/api/assessment/attempts/${attempt.id}/answers`,"PUT",body)).status,200);
  }
  const completion=await api(`/api/assessment/attempts/${attempt.id}/finish`,"POST",{});
  assert.equal(completion.status,200,await completion.clone().text());
  const report=await completion.json();
  assert.equal(report.questions.find(question=>question.graded).graded.passed,3);
  const {skills:checkedSkills}=await (await api(competenciesUrl)).json();
  const assessed=checkedSkills.find(skill=>skill.slug==="javascript").result;
  assert.equal(assessed.attemptId,attempt.id);
  assert.equal(assessed.percent,report.skills.find(skill=>skill.slug==="javascript").percent);
  const anotherUser=await fetch(base+"/api/auth/register",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({username:`tester_${randomUUID().slice(0,8)}`,password:"another-local-test-only"})});
  assert.equal(anotherUser.status,201);
  const anotherCookie=anotherUser.headers.get("set-cookie").split(";")[0];
  const anotherMap=await (await fetch(base+competenciesUrl,{headers:{Cookie:anotherCookie}})).json();
  assert.equal(anotherMap.skills.find(skill=>skill.slug==="javascript").result,null);
  assert.deepEqual(await (await fetch(base+resumeDraftUrl,{headers:{Cookie:anotherCookie}})).json(),{});

  const practiceUrl="/api/assessment/practice/react";
  const appCount=(await q("SELECT count(*)::int AS count FROM job_applications WHERE user_id=$1",[user.id])).rows[0].count;
  assert.equal((await api(practiceUrl,"POST",{level:"expert"})).status,400);
  const trainingRequests=await Promise.all([
    api(practiceUrl,"POST",{level:"junior"}),
    api(practiceUrl,"POST",{level:"junior"}),
  ]);
  assert.ok(trainingRequests.every(response=>response.status===200));
  const [training,duplicate]=await Promise.all(trainingRequests.map(response=>response.json()));
  assert.equal(training.id,duplicate.id);
  assert.equal(training.vacancy_id,null);
  assert.equal(training.practice_skill,"react");
  assert.ok(training.questions.length && training.questions.every(question=>question.skill==="react" && !("correct" in question) && !("grader" in question)));
  const trainingAttempt=`/api/assessment/attempts/${training.id}`;
  assert.equal((await fetch(base+trainingAttempt,{headers:{Cookie:anotherCookie}})).status,404);
  assert.equal((await api(`${trainingAttempt}/finish`,"POST",{})).status,409);
  const pendingMap=await (await api(competenciesUrl)).json();
  assert.deepEqual(pendingMap.skills.find(skill=>skill.slug==="react").pendingPractice,{id:training.id,level:"junior"});

  const answerTraining=async (session,correct)=>{
    const path=`/api/assessment/attempts/${session.id}`;
    const {snapshot}=(await q("SELECT t.snapshot FROM vacancy_tests t JOIN test_attempts a ON a.test_id=t.id WHERE a.id=$1",[session.id])).rows[0];
    for (const question of snapshot.questions) {
      const option=correct ? question.correct : (question.correct+1)%question.options.length;
      assert.equal((await api(`${path}/answers`,"PUT",{questionId:question.id,option})).status,200);
    }
    const saved=await (await api(path)).json();
    assert.equal(saved.answers.length,session.questions.length);
    const finished=await api(`${path}/finish`,"POST",{});
    assert.equal(finished.status,200,await finished.clone().text());
    return finished.json();
  };
  assert.equal((await answerTraining(training,false)).score,0);
  const repeat=await (await api(practiceUrl,"POST",{level:"junior"})).json();
  assert.notEqual(repeat.id,training.id);
  const improved=await answerTraining(repeat,true);
  assert.equal(improved.score,100);
  assert.deepEqual(improved.comparison,[{name:"React",before:0,after:100}]);
  const practiceMap=await (await api(competenciesUrl)).json();
  const reactSkill=practiceMap.skills.find(skill=>skill.slug==="react");
  assert.equal(reactSkill.result.attemptId,repeat.id);
  assert.equal(reactSkill.result.practice,true);
  assert.equal(reactSkill.pendingPractice,null);
  assert.equal((await q("SELECT count(*)::int AS count FROM job_applications WHERE user_id=$1",[user.id])).rows[0].count,appCount);

  const options={language:"ru",length:"standard",tone:"neutral"};
  assert.equal((await api(`/api/letters/${vacancy.id}/generate`,"POST",options)).status,400);
  assert.equal(aiRequests.length,0);
  const generated=await api(`/api/letters/${vacancy.id}/generate`,"POST",{...options,consent:true});
  assert.equal(generated.status,200,await generated.clone().text());
  assert.match((await generated.json()).body,/Личный проект на JavaScript/);
  assert.equal(JSON.parse(aiRequests[0].messages.at(-1).content).vacancy,null);
  assert.ok(!JSON.stringify(aiRequests[0]).includes(draft.contact));
  assert.equal((await api(`/api/letters/${vacancy.id}`,"PUT",{body:"Ручной черновик теста",language:"ru",length:"standard",tone:"neutral"})).status,200);
  assert.equal((await api(`/api/applications/${vacancy.id}`,"PUT",{status:"applied"})).status,200);
  const statsResponse=await api("/api/career-stats");
  assert.equal(statsResponse.status,200);
  assert.ok((await statsResponse.json()).history.some(item=>item.id===repeat.id && item.title==="Тренировка · React"));
  await q("UPDATE vacancies SET expires_at=now()-interval '1 second' WHERE id=$1",[vacancy.id]);
  assert.equal((await api(`/api/vacancies/${vacancy.id}`)).status,404);
  assert.ok(!(await (await api("/api/vacancies?q=Fixture")).json()).items.some(item=>item.id===vacancy.id));
  assert.equal((await (await api("/api/vacancies/saved")).json()).items.find(item=>item.id===vacancy.id).current,false);
  const applications = (await (await api("/api/applications")).json()).items;
  assert.equal(applications.find(item=>item.vacancy_id===vacancy.id).note,"Вернуться позже");
  assert.equal(applications.find(item=>item.vacancy_id===vacancy.id).current,false);
  assert.equal((await api("/api/admin/career/settings/ai","PATCH",{requestLimit:50,tokenLimit:10000})).status,403);
  await q("UPDATE users SET role='admin' WHERE id=$1",[user.id]);
  const settings=await (await api("/api/admin/career/settings")).json();
  assert.deepEqual(settings.sync_hours_utc,[6,18]);
  assert.equal((await api("/api/admin/sources","POST",{adapter:"telegram",address:"@example123"})).status,400);
  assert.ok((await (await api("/api/admin/sources")).json()).items.every(item=>item.adapter!=="telegram"));
  const address=`https://jobs.example/${username}`;
  const newSource=await api("/api/admin/sources","POST",{address,name:"Новое тестовое объявление"});
  assert.equal(newSource.status,201,await newSource.clone().text());
  assert.equal((await api("/api/admin/sources","POST",{address})).status,409);
  const newSourceId=(await newSource.json()).id;
  assert.equal((await api(`/api/admin/sources/${newSourceId}`,"PATCH",{category:"interviews",syncInterval:1680,archived:true})).status,200);
  await q("DELETE FROM vacancy_sources WHERE id=$1",[newSourceId]);
  const { syncSource }=await import("../server/sources/sync.js");
  const { adapters }=await import("../server/sources/adapters.js");
  const source=(await q(`INSERT INTO vacancy_sources(adapter,canonical_key,kind,name,link,category,status,enabled,verified_at)
    VALUES('partner_feed',$1,'feed','Local source',$1,'vacancies','active',true,now()) RETURNING id`,[address])).rows[0];
  await q("INSERT INTO source_sync_state(source_id) VALUES($1)",[source.id]);
  const sample={id:"1002",revision:1,vacancy:{title:"Frontend для теста",company:"Example",originalUrl:address,status:"active"}};
  const partnerPull=adapters.partner_feed.pull;
  adapters.partner_feed.pull=async()=>({items:[sample]});
  t.after(()=>{adapters.partner_feed.pull=partnerPull;});
  assert.equal((await syncSource(source.id,{diagnostic:true})).status,"skipped");
  await q(`INSERT INTO source_permissions(source_id,evidence,can_collect,can_store,can_publish,can_publish_contacts,can_use_ai,retention_days)
    VALUES($1,'Локальная фикстура',true,true,true,false,false,7)`,[source.id]);
  const outcomes=await Promise.all([syncSource(source.id),syncSource(source.id)]);
  assert.deepEqual(outcomes.map(outcome=>outcome.status).sort(),["ok","skipped"]);
  const imported=await q("SELECT id,status FROM vacancies WHERE source_id=$1",[source.id]);
  assert.equal(imported.rows.length,1);
  assert.equal(imported.rows[0].status,"active");
  sample.revision++;
  sample.vacancy.status="closed";
  assert.equal((await syncSource(source.id,{diagnostic:true})).status,"ok");
  assert.equal((await q("SELECT status FROM vacancies WHERE id=$1",[imported.rows[0].id])).rows[0].status,"closed");
  assert.equal((await api(`/api/vacancies/${imported.rows[0].id}`)).status,404);
  await q("UPDATE vacancies SET status='active' WHERE id=$1",[imported.rows[0].id]);
  await q(`UPDATE source_permissions SET can_publish=false WHERE source_id=$1`,[source.id]);
  assert.equal((await api(`/api/vacancies/${imported.rows[0].id}`)).status,404);
  await q("DELETE FROM vacancies WHERE source_id=$1",[source.id]);
  await q("DELETE FROM vacancy_sources WHERE id=$1",[source.id]);

  const { normalizeHimalayas }=await import("../server/sources/himalayas.js");
  const apiSource=(await q(`INSERT INTO vacancy_sources(adapter,canonical_key,kind,name,link,category,status,enabled,verified_at)
    VALUES('himalayas',$1,'feed','Himalayas test','https://himalayas.app/jobs','vacancies','active',true,now()) RETURNING id`,[username])).rows[0];
  await q(`INSERT INTO source_permissions(source_id,evidence,can_collect,can_store,can_publish,can_publish_contacts,can_use_ai,retention_days)
    SELECT $1,p.evidence,p.can_collect,p.can_store,p.can_publish,p.can_publish_contacts,p.can_use_ai,p.retention_days
    FROM source_permissions p JOIN vacancy_sources s ON s.id=p.source_id WHERE s.canonical_key='himalayas'`,[apiSource.id]);
  await q("INSERT INTO source_sync_state(source_id) VALUES ($1)",[apiSource.id]);
  const guid=`https://himalayas.app/companies/example/jobs/${username}`;
  const applyLink=`${guid}?utm_source=api`;
  const nowMillis=Date.now();
  const frontend={title:"Fixture Himalayas Frontend",companyName:"Example",guid,applicationLink:applyLink,
    expiryDate:Math.floor(nowMillis/1000)+3600,locationRestrictions:["Germany"],seniority:["Mid-level"],minSalary:90000,currency:"EUR",salaryPeriod:"annual"};
  const expired={...frontend,guid:`${guid}-old`,expiryDate:Math.floor(nowMillis/1000)-60};
  let published=[frontend,expired];
  let fetchError=false;
  const realPull=adapters.himalayas.pull;
  adapters.himalayas.pull=async()=>{
    if (fetchError) throw new Error("fixture_api_unavailable");
    return normalizeHimalayas([{jobs:published},{jobs:published}],new Date(nowMillis));
  };
  t.after(()=>{adapters.himalayas.pull=realPull;});
  assert.equal((await syncSource(apiSource.id,{diagnostic:true})).vacancies,1);
  assert.equal((await syncSource(apiSource.id,{diagnostic:true})).vacancies,0);
  const {items}=await (await api(`/api/vacancies?source=${apiSource.id}`)).json();
  assert.equal(items.length,1);
  const [external]=items;
  assert.equal(external.apply_url,applyLink);
  assert.equal(external.original_url,guid);
  assert.equal(external.seniority,"middle");
  assert.equal(Number(external.salary_min),90000);
  assert.equal(external.salary_period,"annual");
  assert.equal((await api(`/api/vacancies/${external.id}/saved`,"PUT",{saved:true})).status,200);
  fetchError=true;
  assert.equal((await syncSource(apiSource.id,{diagnostic:true})).status,"error");
  assert.equal((await api(`/api/vacancies/${external.id}`)).status,200);
  fetchError=false;
  published=[];
  assert.equal((await syncSource(apiSource.id,{diagnostic:true})).status,"ok");
  assert.equal((await api(`/api/vacancies/${external.id}`)).status,404);
  assert.equal((await (await api("/api/vacancies/saved")).json()).items.find(item=>item.id===external.id).current,false);
  await q("DELETE FROM vacancies WHERE source_id=$1",[apiSource.id]);
  await q("DELETE FROM vacancy_sources WHERE id=$1",[apiSource.id]);

  const search = `FixtureSort ${username}`;
  const byName = `${search} Developer`;
  const byCompany = "Vacancy company match";
  const byDescription = "Vacancy description match";
  const fixtures = [
    [search,"Z company",null,90_000,"USD","annual",12,4,3,"ru"],
    [byName,"B company",null,120_000,"USD","annual",36,3,2,"international"],
    [byCompany,`C company ${search}`,null,12_000,"USD","monthly",null,null,1,"international"],
    [byDescription,"A company",search,130_000,"EUR","annual",6,2,0,null],
    [`${search} expired`,"D company",null,200_000,"USD","annual",1,-1,0,"ru"],
  ];
  const fixtureIds=[];
  for (const [title,company,description,salary,currency,salaryPeriod,experience,daysToClose,daysAgo,market] of fixtures) {
    const { rows }=await q(`INSERT INTO vacancies(external_id,title,company,description,salary_max,currency,salary_period,experience_months,expires_at,published_at,status,market)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,now()+($9::int*interval '1 day'),now()-($10::int*interval '1 day'),'active',$11) RETURNING id`,
    [randomUUID(),title,company,description,salary,currency,salaryPeriod,experience,daysToClose,daysAgo,market]);
    fixtureIds.push(rows[0].id);
  }
  const sorted = async filters => {
    const response=await api(`/api/vacancies?${new URLSearchParams({q:search,...filters})}`);
    assert.equal(response.status,200,await response.clone().text());
    return (await response.json()).items.map(item=>item.title);
  };
  assert.deepEqual(await sorted({sort:"relevance"}),[search,byName,byCompany,byDescription]);
  assert.deepEqual(await sorted({market:"ru"}),[search]);
  assert.deepEqual(await sorted({market:"international"}),[byName,byCompany]);
  assert.deepEqual(await sorted({sort:"closing"}),[byDescription,byName,search,byCompany]);
  assert.deepEqual(await sorted({sort:"experience"}),[byDescription,search,byName,byCompany]);
  assert.deepEqual(await sorted({sort:"company"}),[byDescription,byName,byCompany,search]);
  assert.deepEqual(await sorted({sort:"salary",currency:"USD",salaryPeriod:"annual"}),[byName,search]);
  assert.deepEqual(await sorted({sort:"salary_asc",currency:"USD",salaryPeriod:"annual"}),[search,byName]);
  assert.deepEqual(await sorted({sort:"salary",currency:"USD",salaryPeriod:"monthly"}),[byCompany]);
  assert.equal((await api(`/api/vacancies?sort=salary_asc`)).status,400);
  await q("DELETE FROM vacancies WHERE id=ANY($1)",[fixtureIds]);

  await q("DELETE FROM users WHERE id=$1",[user.id]);
  await q("DELETE FROM vacancies WHERE id=$1",[vacancy.id]);
});
