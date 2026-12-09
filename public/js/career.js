/* Career views use DOM text nodes for incoming vacancies, profiles and generated content. */
const Career = (() => {
  const views = {};
  const tracks = [["frontend","Frontend"],["backend","Backend"],["fullstack","Fullstack"]];
  const levels = [["junior","Junior"],["middle","Middle"],["senior","Senior"]];
  const work = [["remote","Удалённо"],["office","Офис"],["hybrid","Гибрид"]];
  const markets = [["ru","Россия"],["international","Международный"]];
  const salaryPeriods = [["hourly","В час"],["weekly","В неделю"],["fortnightly","За две недели"],["monthly","В месяц"],["annual","В год"]];
  const vacancySorts = [["relevance","По релевантности поиска"],["newest","Сначала новые"],["oldest","Сначала старые"],
    ["salary","По зарплате ↓"],["salary_asc","По зарплате ↑"],["experience","Сначала с меньшим опытом"],
    ["closing","Сначала истекающие"],["company","По названию компании"],["matches","По совпадению навыков"]];
  const statuses = [
    ["saved","В избранном"],["interested","Интересует"],["preparing","Готовлюсь"],["test_started","Тестирование начато"],
    ["test_passed","Тестирование пройдено"],["letter_ready","Письмо подготовлено"],["applied","Откликнулся"],["answered","Получен ответ"],
    ["invited","Приглашён на собеседование"],["interviewed","Собеседование пройдено"],["rejected","Получен отказ"],["offer","Получен оффер"],
  ];
  const kinds = [["theory","Теория"],["choice","Выбор ответа"],["code","Анализ кода"],["debug","Поиск ошибки"],
    ["prediction","Результат программы"],["practical","Практика"],["architecture","Архитектура"]];
  const translated = (values,key) => values.find(([id])=>id===key)?.[1] || "";
  const fmtDate = value => value ? new Date(value).toLocaleString("ru-RU",{dateStyle:"medium",timeStyle:"short"}) : "—";
  const pct = value => value == null ? "—" : `${Number(value).toLocaleString("ru-RU")}%`;
  const last = { params:new URLSearchParams(), attempt:null, title:"" };
  let filterOptions;

  function node(tag, props={}, ...children){
    const element=document.createElement(tag);
    for (const [key,value] of Object.entries(props)) {
      if (value==null) continue;
      if (key==="className") element.className=value;
      else if (key.startsWith("on")) element.addEventListener(key.slice(2),value);
      else if (typeof value==="boolean") { if(value) element.setAttribute(key,""); }
      else element.setAttribute(key,String(value));
    }
    element.append(...children.flat(Infinity).filter(item=>item!=null && item!==false));
    return element;
  }
  const btn = (label, action, css="ghost sm") => node("button",{type:"button",className:`btn ${css}`,onclick:async event=>{
    const element=event.currentTarget;
    element.disabled=true;
    try { await action(element); }
    catch(error) { toast(error.message); }
    finally { element.disabled=false; }
  }},label);
  const hint = text => node("p",{className:"hint"},text);
  const errorMsg = text => node("p",{className:"career-error",role:"alert"},text);
  const group = (...items) => node("div",{className:"career-actions"},items);
  const card = (...items) => node("article",{className:"career-card"},items);
  const list = (...items) => node("div",{className:"career-list"},items);
  const title = text => node("h2",{},text);
  const field = (label, input) => node("label",{className:"career-field"},node("span",{},label),input);
  const input = (name, value="", props={}) => node("input",{name,value,...props});
  const textarea = (name,value="",max=4000) => node("textarea",{name,rows:4,maxlength:max},value);
  const val = (form,key) => form.elements.namedItem(key)?.value?.trim() || "";
  const num = (form,key) => val(form,key)==="" ? null : Number(val(form,key));
  const select = (name,options,value="",empty="") => {
    const values=empty ? [["",empty],...options] : options;
    return node("select",{name},values.map(([id,label])=>node("option",{value:id,selected:String(id)===String(value)},label)));
  };
  const check = (name,label,checked=false) => node("label",{className:"career-check"},node("input",{type:"checkbox",name,checked}),label);
  const desc = (heading, text) => text ? node("div",{},node("h4",{},heading),node("p",{className:"career-preline"},text)) : null;
  const status = (text="") => node("p",{className:"hint career-status",role:"status"},text);
  const link = (label,href) => {
    try {
      const url=new URL(href);
      if(url.protocol==="https:" && !url.username && !url.password) return node("a",{href:url.href,target:"_blank",rel:"noopener noreferrer"},label);
    } catch {}
    return null;
  };
  function submit(form,action,label="Сохранить") {
    const message=status();
    const button=node("button",{className:"btn sm cta",type:"submit"},label);
    form.append(group(button,message));
    form.addEventListener("submit",async event=>{
      event.preventDefault();
      button.disabled=true;
      message.textContent="Сохраняю…";
      try { await action(form,message); }
      catch(error) { message.textContent=error.message; }
      finally { button.disabled=false; }
    });
    return form;
  }

  function shell(view, heading){
    const host=document.getElementById(`tab-${view}`);
    const region=node("div",{className:"career-view"},heading ? title(heading) : null);
    host.replaceChildren(region);
    return region;
  }

  async function jobOptions(){
    if(!filterOptions) filterOptions=await api("GET","/api/vacancies/options");
    return filterOptions;
  }
  function salary(v){
    if(v.salary_min==null && v.salary_max==null) return "";
    const f=v=>Number(v).toLocaleString("ru-RU");
    const range=v.salary_min==null ? `до ${f(v.salary_max)}` : v.salary_max==null ? `от ${f(v.salary_min)}`
      : Number(v.salary_min)===Number(v.salary_max) ? f(v.salary_min) : `${f(v.salary_min)}–${f(v.salary_max)}`;
    return [range,v.currency,translated(salaryPeriods,v.salary_period).toLowerCase()].filter(Boolean).join(" ");
  }
  function traits(v){
    return [translated(tracks,v.direction),translated(levels,v.seniority),translated(work,v.work_format),translated(markets,v.market),v.location,salary(v)].filter(Boolean);
  }
  function jobCard(v){
    const tags=traits(v);
    return card(node("h3",{},v.title),v.company ? hint(v.company) : null,
      tags.length ? node("p",{className:"career-tags"},tags.join(" · ")) : null,
      v.skills.length ? hint(v.skills.map(skill=>skill.name).join(" · ")) : null,
      v.readiness==null ? null : hint(`Техническая готовность · ${pct(v.readiness)}`),
      v.source ? link(`Источник — ${v.source}`,v.original_url||v.employer_url) : null,
      group(btn("Открыть",()=>openJob(v.id),"sm"),btn(v.saved?"В избранном":"Сохранить",async button=>{
        v.saved=(await api("PUT",`/api/vacancies/${v.id}/saved`,{saved:!v.saved})).saved;
        button.textContent=v.saved?"В избранном":"Сохранить";
      })));
  }

  views.vacancies=async function vacancies(){
    const region=shell("vacancies","Вакансии");
    const body=node("div",{},status("Загружаю вакансии…"));
    region.append(body);
    try {
      const {skills,sources,lastSyncAt,currencies=[]}=await api("GET","/api/vacancies/options");
      const params=last.params;
      const currencyCodes=[...new Set(["RUB","USD","EUR","KZT",...currencies,params.get("currency")].filter(Boolean))];
      const form=node("form",{className:"career-filter"},
        field("Поиск",input("q",params.get("q")||"",{type:"search",maxlength:120,placeholder:"Должность, компания, технология"})),
        field("Рынок",select("market",markets,params.get("market"),"Все рынки")),
        field("Направление", select("direction",tracks,params.get("direction"),"Все направления")),
        field("Уровень",select("seniority",levels,params.get("seniority"),"Все уровни")),
        field("Формат",select("workFormat",work,params.get("workFormat"),"Любой")),
        field("Местоположение",input("location",params.get("location")||"",{maxlength:120})),
        field("Технология",select("skills",skills.map(item=>[item.slug,item.name]),params.get("skills"),"Любая")),
        field("Минимальная зарплата",input("minSalary",params.get("minSalary")||"",{type:"number",min:0})),
        field("Валюта",select("currency",currencyCodes.map(code=>[code,code==="RUB"?"₽ (RUB)":code]),params.get("currency"),"Любая")),
        field("Период оплаты",select("salaryPeriod",[...salaryPeriods,["unspecified","Не указан"]],params.get("salaryPeriod"),"Любой")),
        field("Опыт до, месяцев",input("experience",params.get("experience")||"",{type:"number",min:0,max:720})),
        field("За период",select("days",[["1","Сутки"],["7","Неделя"],["30","Месяц"],["90","Три месяца"]],params.get("days"),"За всё время")),
        field("Источник",select("source",sources.map(s=>[s.id,s.name]),params.get("source"),"Все источники")),
        field("Сортировка",select("sort",vacancySorts,params.get("sort")||"relevance")));
      const updatePayRequirements = () => {
        const bySalary = ["salary","salary_asc"].includes(val(form,"sort")) || val(form,"minSalary")!=="";
        form.elements.currency.required=bySalary;
        form.elements.salaryPeriod.required=bySalary;
      };
      form.addEventListener("input",updatePayRequirements);
      updatePayRequirements();
      submit(form,async()=>{
        last.params=new URLSearchParams([...new FormData(form)].filter(([,value])=>value));
        await page(0);
      },"Применить");
      const output=list();
      body.replaceChildren(group(btn("Избранное",showSaved),lastSyncAt?hint(`Последняя синхронизация · ${fmtDate(lastSyncAt)}`):null),form,output);
      let sequence=0;
      async function page(offset) {
        const request=++sequence;
        const query=new URLSearchParams(last.params);
        query.set("offset",offset);
        if(!offset) output.replaceChildren(status("Загружаю…"));
        try {
          const result=await api("GET",`/api/vacancies?${query}`);
          if(request!==sequence || !output.isConnected) return;
          if(!offset) output.replaceChildren();
          else output.querySelector("[data-next-page]")?.remove();
          output.append(...result.items.map(jobCard));
          if(!offset && !result.items.length) output.append(hint("Актуальных вакансий по этим условиям пока нет."));
          if(result.next!=null){
            const more=btn("Показать ещё",()=>page(result.next));
            more.dataset.nextPage="";
            output.append(more);
          }
        } catch(error) { if(request===sequence) output.replaceChildren(errorMsg(error.message)); }
      }
      await page(0);
    } catch(error) { body.replaceChildren(errorMsg(error.message)); }
  };

  async function showSaved(){
    const region=shell("vacancies","Избранное");
    region.append(group(btn("К вакансиям",views.vacancies)));
    const output=list(status("Загружаю…"));
    region.append(output);
    await cursorPage(output,"/api/vacancies/saved",v=>card(node("h3",{},v.title),
      hint(v.current ? v.company || "Актуальна" : "Неактуальна"),
      group(v.current ? btn("Открыть",()=>openJob(v.id)) : null,btn("Убрать из избранного",async button=>{
        await api("PUT",`/api/vacancies/${v.id}/saved`,{saved:false});
        button.closest("article").remove();
      }))),"Пока нет сохранённых вакансий.");
  }

  async function cursorPage(output,path,render,empty,after=null){
    try {
      const data=await api("GET",after ? `${path}?after=${encodeURIComponent(after)}` : path);
      if(!output.isConnected) return;
      if(!after) output.replaceChildren();
      else output.querySelector("[data-next-page]")?.remove();
      output.append(...data.items.map(render));
      if(!data.items.length && !after) output.append(hint(empty));
      if(data.next){
        const more=btn("Показать ещё",()=>cursorPage(output,path,render,empty,data.next));
        more.dataset.nextPage="";
        output.append(more);
      }
    } catch(error){ output.replaceChildren(errorMsg(error.message)); }
  }

  async function openJob(id){
    const region=shell("vacancies");
    region.append(group(btn("К вакансиям",views.vacancies)), status("Загружаю вакансию…"));
    try {
      const [v,attempts]=await Promise.all([api("GET",`/api/vacancies/${id}`),api("GET",`/api/assessment/vacancies/${id}`)]);
      if(!region.isConnected) return;
      const skills=(label,type)=>{
        const selected=v.skills.filter(skill=>skill.required===type);
        return selected.length ? node("div",{},node("h4",{},label),group(selected.map(skill=>
          node("a",{className:"btn ghost sm",href:competencyHref(skill.slug,id)},skill.name)))) : null;
      };
      const completed=attempts.find(attempt=>attempt.completed_at);
      const pending=attempts.find(attempt=>!attempt.completed_at);
      const start=()=>beginAttempt(id,v.title);
      region.replaceChildren(group(btn("К вакансиям",views.vacancies)),title(v.title),v.company?hint(v.company):null,
        node("p",{className:"career-tags"},traits(v).join(" · ")),
        card(desc("О вакансии",v.description),desc("Обязанности",v.responsibilities),
          skills("Обязательные навыки",true),skills("Дополнительные навыки",false),
          desc("Опыт",v.experience_text || (v.experience_months==null?"":`От ${v.experience_months} мес.`)),
          desc("Контакт работодателя",v.contact),
          hint([v.source,v.published_at?fmtDate(v.published_at):null,"Актуальна"].filter(Boolean).join(" · ")),
          group(link(v.source ? `Оригинал на ${v.source}` : "Оригинал публикации",v.original_url||v.employer_url)),
          group(btn(pending?"Продолжить тест":completed?"Повторить тест":"Откликнуться · пройти тест",start,"sm cta"),
            btn(v.saved?"В избранном":"В избранное",async button=>{
              v.saved=(await api("PUT",`/api/vacancies/${id}/saved`,{saved:!v.saved})).saved;
              button.textContent=v.saved?"В избранном":"В избранное";
            }),
            btn("Добавить в мои отклики",async()=>{
              await api("PUT",`/api/applications/${id}`,{status:"interested"});
              toast("Добавлено в «Мои отклики».");
            }))),
        completed ? card(node("h3",{},"Подготовка к отклику"),
          group(btn("Последний результат",()=>openAttempt(completed.id,v.title)),
            btn("Сопроводительное письмо",()=>showLetter(region,id,v.title)),
            link("Перейти к отклику",v.apply_url||v.original_url||v.employer_url),
            btn("Отметить отправленный отклик",()=>markApplied(id)))) : null);
    } catch(error){ region.replaceChildren(group(btn("К вакансиям",views.vacancies)),errorMsg(error.message)); }
  }

  async function markApplied(id){
    await api("PUT",`/api/applications/${id}`,{status:"applied"});
    toast("Отклик отмечен как отправленный.");
  }

  async function beginAttempt(id,titleText){
    const attempt=await api("POST",`/api/assessment/vacancies/${id}`,{});
    last.attempt=attempt;
    last.title=titleText;
    setView("assessment");
  }

  async function beginPractice(slug,level){
    last.attempt=await api("POST",`/api/assessment/practice/${encodeURIComponent(slug)}`,{level});
    last.title=`Тренировка · ${last.attempt.practice_name}`;
    setView("assessment");
    window.scrollTo({top:0});
  }

  async function openAttempt(id,titleText){
    last.attempt=await api("GET",`/api/assessment/attempts/${id}`);
    last.title=last.attempt.practice_skill ? `Тренировка · ${last.attempt.practice_name}` : titleText;
    setView("assessment");
    if(last.attempt.practice_skill) window.scrollTo({top:0});
  }

  views.assessment=function assessment(){
    const data=last.attempt;
    const region=shell("assessment",last.title||"Технический тест");
    if(!data){ region.append(hint("Открой вакансию, чтобы начать технический тест.")); return; }
    const heading=region.querySelector("h2");
    heading.tabIndex=-1;
    heading.focus({preventScroll:true});
    if(data.practice_skill){
      region.append(group(btn("К навыку",()=>{
        const href=competencyHref(data.practice_skill);
        if(location.hash===href) setView("ready");
        else location.hash=href;
        window.scrollTo({top:0});
      })));
    }else{
      const back=btn("К вакансии",()=>{setView("vacancies");return openJob(data.vacancy_id);});
      region.append(group(back,btn("Мои отклики",()=>setView("applications"))));
    }
    if(data.completed_at){ renderReport(region,data); return; }
    region.append(hint(data.practice_skill ?
      `${translated(levels,data.level)} · вопросов: ${data.questions.length} · ответы сохраняются по мере заполнения.` : data.diagnostic ?
      "Диагностический тест. Для требований этой вакансии пока недостаточно подходящих вопросов." :
      `Технический тест · ${translated(levels,data.level)} · ответы сохраняются по мере заполнения.`));
    const saved=new Map(data.answers.map(answer=>[answer.question_id,answer]));
    const pending=new Map(), failed=new Set();
    const message=status();
    const form=node("form",{className:"career-list"});
    function save(question,payload,onError){
      const prior=pending.get(question.id)||Promise.resolve();
      const sequence=prior.then(async()=>{
        try {
          await api("PUT",`/api/assessment/attempts/${data.id}/answers`,{questionId:question.id,...payload});
          saved.set(question.id,{option_index:payload.option,code:payload.code});
          failed.delete(question.id);
          message.textContent=`Сохранено ${saved.size} из ${data.questions.length}`;
        } catch(error) {
          failed.add(question.id);
          onError?.();
          message.textContent=`${error.message} Повтори сохранение.`;
        }
      });
      pending.set(question.id,sequence);
      return sequence;
    }
    for(const [index,question] of data.questions.entries()){
      const legend=node("legend",{},`${index+1}. ${question.skillName} · ${translated(kinds,question.kind)}`);
      if(question.starter){
        const editor=textarea(`code_${question.id}`,saved.get(question.id)?.code||question.starter,6000);
        editor.setAttribute("spellcheck","false");
        editor.className="career-code";
        editor.addEventListener("input",()=>failed.add(question.id));
        form.append(node("fieldset",{className:"career-card"},legend,node("p",{className:"career-preline"},question.prompt),
          field("Решение на JavaScript",editor),group(btn("Сохранить код",()=>save(question,{code:editor.value})),
            btn("Открыть в учебной лаборатории",()=>codeToSandbox(editor.value,"js")))));
        continue;
      }
      const choices=question.options.map((option,i)=>{
        const radio=node("input",{type:"radio",name:`q_${question.id}`,value:i,checked:saved.get(question.id)?.option_index===i});
        radio.addEventListener("change",()=>save(question,{option:i},()=>{radio.checked=false;}));
        return node("label",{className:"career-choice"},radio,node("span",{},option));
      });
      form.append(node("fieldset",{className:"career-card"},legend,
        node("p",{className:"career-preline"},question.prompt),choices));
    }
    region.append(form,group(btn(data.practice_skill ? "Завершить тренировку" : "Завершить тест",async()=>{
      await Promise.all(pending.values());
      if(failed.size) throw new Error("Сохрани ответы, отмеченные ошибкой.");
      const report=await api("POST",`/api/assessment/attempts/${data.id}/finish`,{});
      last.attempt={...data,report,completed_at:new Date().toISOString()};
      views.assessment();
    },"sm cta"),message));
  };

  function renderReport(region,data){
    const report=data.report;
    if(!report) return;
    const heading=data.practice_skill ? `Результат тренировки · ${pct(report.score)}` :
      report.score==null ? "Диагностика" : `Техническая готовность · ${pct(report.score)}`;
    const summary=data.practice_skill ? `Верных ответов: ${report.questions.filter(question=>question.correct).length} из ${report.questions.length}` :
      report.score==null ? `Результат по общим вопросам · ${pct(report.diagnosticScore)}` : `Проверено навыков: ${report.checked} из ${report.total}`;
    region.append(card(node("h3",{},heading),hint(summary),
      report.skills.map(skill=>node("p",{},`${skill.name}${skill.required && !data.practice_skill?" · обязательный":""} · ${skill.percent==null?"не проверен":pct(skill.percent)}`)),
      data.vacancy_id ? group(btn("Составить письмо",()=>showLetter(region,data.vacancy_id,last.title),"sm cta")) : null));
    if(report.recommendations.length){
      region.append(card(node("h3",{},"План подготовки"),
        node("ol",{},report.recommendations.map(rec=>node("li",{},rec.name,
          rec.materials.length ? group(rec.materials.map(m=>m.exerciseId ?
            btn(findEx(m.exerciseId)?.t||"Практика",()=>openExercise(m.exerciseId)) :
            btn(LES[m.lessonId]?.t||"Урок",()=>openCareerLesson(m.lessonId)))) :
            group(btn("Найти дополнительный материал",async button=>{
              const items=await api("GET",`/api/assessment/materials/${rec.slug}`);
              if(items.length) button.closest("li").append(list(items.map(item=>card(desc(item.title,item.body)))));
              else {
                await api("POST",`/api/assessment/materials/${rec.slug}/request`,{});
                button.textContent="Запрос на материал сохранён";
              }
            })))))));
    }
    if(report.comparison?.length) region.append(card(node("h3",{},data.practice_skill ? "Сравнение с предыдущей тренировкой" : "До и после"),
      report.comparison.map(skill=>hint(`${skill.name} · ${pct(skill.before)} → ${pct(skill.after)}`))));
    region.append(card(node("h3",{},"Разбор ответов"),report.questions.map(question=>
      node("details",{},node("summary",{},`${question.correct?"Верно":"Ошибка"} · ${question.skillName}`),
        node("p",{className:"career-preline"},question.prompt),
        question.graded ? hint(`Пройдено проверок: ${question.graded.passed} из ${question.graded.total}`) :
          [hint(`Твой ответ: ${question.options[question.answer]??"—"}`),hint(`Ожидалось: ${question.options[question.expected]}`)],
        node("p",{},question.explanation),
        !question.correct && question.explanationForAnswer ? node("p",{},question.explanationForAnswer) : null))));
  }

  async function showLetter(region,id,vacancyTitle){
    const old=region.querySelector("[data-letter]");
    if(old){ old.scrollIntoView({block:"start"}); return; }
    const panel=card(node("h3",{},"Сопроводительное письмо"),status("Загружаю версии…"));
    panel.dataset.letter="";
    region.append(panel);
    await renderLetter(panel,id,vacancyTitle);
    panel.scrollIntoView({block:"start"});
  }

  async function renderLetter(panel,id,vacancyTitle){
    try {
      const [{versions},{providers}]=await Promise.all([api("GET",`/api/letters/${id}`),api("GET","/api/letters/config")]);
      const previous=versions[0];
      const saved=previous?.settings||{};
      const form=node("form",{className:"career-form"});
      const editor=textarea("body",previous?.body||"",12000);
      editor.setAttribute("placeholder","Напиши черновик письма или сгенерируй его.");
      const message=status();
      const options=()=>({language:val(form,"language"),length:val(form,"length"),tone:val(form,"tone"),includeTest:form.elements.includeTest.checked});
      form.append(node("div",{className:"career-grid"},
        field("Язык",select("language",[["ru","Русский"],["en","Английский"]],saved.language||"ru")),
        field("Формат",select("length",[["telegram","Короткое сообщение"],["standard","Стандартное письмо"],["extended","Расширенное письмо"]],saved.length||"standard")),
        field("Тон",select("tone",[["business","Деловой"],["neutral","Нейтральный"],["confident","Уверенный"]],saved.tone||"neutral"))),
        check("includeTest","Разрешаю добавить подтверждённые в тесте темы в текст письма",Boolean(saved.includeTest)),
        providers.length ? check("consent",`Согласен передать выбранные сведения профиля, текст резюме и разрешённые данные вакансии для подготовки письма. Возможные провайдеры: ${providers.map(provider=>provider.label).join(", ")}.`) : null,
        field("Текст письма",editor),
        group(providers.length ? btn("Сгенерировать",async()=>{
          if(!form.elements.consent.checked) throw new Error("Для генерации нужно согласие на обработку данных.");
          message.textContent="Готовлю черновик…";
          try{
            const data=await api("POST",`/api/letters/${id}/generate`,{...options(),consent:true});
            editor.value=data.body;
            message.textContent="Черновик готов. Проверь текст перед отправкой.";
          } catch(error) { message.textContent=error.message; }
        }) : hint("ИИ недоступен. Черновик можно написать вручную."),btn("Копировать",async()=>{await navigator.clipboard.writeText(editor.value);toast("Письмо скопировано.");}),message));
      submit(form,async()=>{
        await api("PUT",`/api/letters/${id}`,{...options(),body:editor.value});
        await renderLetter(panel,id,vacancyTitle);
        toast("Версия письма сохранена.");
      },"Сохранить версию");
      const history=versions.length ? node("details",{},node("summary",{},"История версий"),
        versions.map(version=>btn(fmtDate(version.created_at),()=>{editor.value=version.body;editor.focus();}))) : null;
      panel.replaceChildren(node("h3",{},"Сопроводительное письмо"),hint(vacancyTitle),form,history);
    } catch(error){ panel.replaceChildren(errorMsg(error.message)); }
  }

  views.applications=async function applications(){
    const region=shell("applications","Мои отклики");
    const output=list(status("Загружаю…"));
    region.append(group(btn("Вакансии",()=>setView("vacancies")),btn("Моя статистика",()=>showStats(region))),output);
    await cursorPage(output,"/api/applications",applicationCard,"Пока нет откликов. Сохрани интересную вакансию или начни тест.");
  };

  function applicationCard(item){
    const id=item.vacancy_id;
    const panel=card(node("h3",{},item.title),hint([item.company,item.current?"Актуальна":"Неактуальна",item.score==null?null:pct(item.score)].filter(Boolean).join(" · ")));
    const automatic=new Set(["test_started","test_passed","letter_ready"]);
    const options=statuses.filter(([key])=>!automatic.has(key)||key===item.status);
    const form=node("form",{className:"career-form"},field("Статус",select("status",options,item.status)),field("Личные заметки",textarea("note",item.note)));
    submit(form,async(inputForm,message)=>{
      const next=val(inputForm,"status");
      if(next===item.status) await api("PATCH",`/api/applications/${id}/note`,{note:val(inputForm,"note")});
      else await api("PUT",`/api/applications/${id}`,{status:next,note:val(inputForm,"note")});
      item.status=next;
      message.textContent="Сохранено.";
    });
    const events=node("div");
    panel.append(form,group(
      item.current ? btn("Открыть вакансию",()=>{setView("vacancies");return openJob(id);}) : null,
      btn("История статусов",()=>cursorPage(events,`/api/applications/${id}/events`,event=>
        hint(`${fmtDate(event.created_at)} · ${translated(statuses,event.status)}`),"История пуста.")),
      btn("Результаты тестов",async()=>{
        const attempts=await api("GET",`/api/assessment/vacancies/${id}`);
        events.replaceChildren(...attempts.map(item=>btn(
          item.completed_at?`${fmtDate(item.completed_at)} · ${pct(item.score??item.diagnostic_score)}`:"Продолжить тест",
          ()=>openAttempt(item.id,panel.querySelector("h3").textContent))));
        if(!attempts.length) events.append(hint("Нет попыток."));
      }),
      item.has_letter||item.current ? btn("Письма",()=>showLetter(panel,id,item.title)) : null),events);
    return panel;
  }

  const profileFields = [
    ["name","Имя",100],["position","Желаемая должность",160],["education","Образование",2000],
    ["personalProjects","Личные проекты",4000],["commercialProjects","Коммерческие проекты",4000],
    ["github","GitHub",800],["portfolio","Портфолио",800],["languages","Иностранные языки",500],["resumeText","Подтверждённый текст резюме",16000],
  ];

  views.candidate=async function candidate(){
    const region=shell("candidate","Профиль соискателя");
    const content=node("div",{},status("Загружаю профиль…"));
    region.append(content);
    try{
      const data=await api("GET","/api/candidate");
      const p=data.profile;
      const form=node("form",{className:"career-form"},
        node("div",{className:"career-grid"},
          ...profileFields.filter(([, , max])=>max<1000).map(([name,label,max])=>
            field(label,input(name,p[name]||"",{maxlength:max,type:["github","portfolio"].includes(name)?"url":"text"}))),
          field("Уровень",select("level",levels,p.level,"Не указан")),
          field("Коммерческий опыт, месяцев",input("experienceMonths",p.experienceMonths??"",{type:"number",min:0,max:900})),
          field("Зарплатные ожидания",input("salary",p.salary??"",{type:"number",min:0})),
          field("Валюта",input("currency",p.currency||"",{maxlength:3,placeholder:"RUB"})),
          field("Предпочтительный формат",select("workFormat",work,p.workFormat,"Любой"))),
        profileFields.filter(([, ,max])=>max>=1000).map(([name,label,max])=>field(label,textarea(name,p[name]||"",max))),
        node("fieldset",{className:"career-card"},node("legend",{},"Заявленные навыки"),
          node("div",{className:"career-skill-list"},data.skills.map(skill=>check(`skill:${skill.slug}`,skill.name,p.skills?.includes(skill.slug))))));
      const readProfile=()=>({
        ...Object.fromEntries(profileFields.map(([name])=>[name,val(form,name)])),
        experienceMonths:num(form,"experienceMonths"),salary:num(form,"salary"),currency:val(form,"currency").toUpperCase()||null,
        level:val(form,"level")||null,workFormat:val(form,"workFormat")||null,
        skills:data.skills.filter(skill=>form.elements[`skill:${skill.slug}`].checked).map(skill=>skill.slug),
      });
      submit(form,async(_,message)=>{
        await api("PUT","/api/candidate",readProfile());
        message.textContent="Профиль сохранён.";
      });
      const upload=input("resume","",{type:"file",accept:".pdf,.docx,.txt"});
      const filePanel=card(node("h3",{},"Файл резюме"),data.resume?node("a",{href:"/api/candidate/resume"},data.resume.name):null,
        field("PDF, DOCX или TXT до 1 МБ",upload),
        group(btn("Загрузить",async()=>{
          const file=upload.files[0];
          if(!file || file.size>1_000_000) throw new Error("Выбери файл размером до 1 МБ.");
          const contents=await new Promise((resolve,reject)=>{
            const reader=new FileReader();
            reader.onload=()=>resolve(String(reader.result).split(",")[1]);
            reader.onerror=()=>reject(new Error("Не удалось прочитать файл."));
            reader.readAsDataURL(file);
          });
          await api("PUT","/api/candidate/resume",{name:file.name,contents});
          await views.candidate();
        }),data.resume ? btn("Удалить файл",async()=>{await api("DELETE","/api/candidate/resume",{});await views.candidate();}) : null));
      content.replaceChildren(group(btn("Конструктор резюме",async()=>{
        const {openResumeBuilder}=await import("/js/resume-builder.js");
        await openResumeBuilder(region,readProfile,data.skills);
      },"sm cta"),btn("Результаты и статистика",()=>showStats(region))),form,filePanel);
    } catch(error){ content.replaceChildren(errorMsg(error.message)); }
  };

  async function showStats(region){
    const old=region.querySelector("[data-career-stats]");
    if(old) {old.scrollIntoView({block:"start"});return;}
    const panel=card(node("h3",{},"Карьерная статистика"),status("Загружаю…"));
    panel.dataset.careerStats="";
    region.append(panel);
    try {
      const data=await api("GET","/api/career-stats");
      const labels={tests:"Тесты",average:"Средний результат тестов",saved:"Сохранённые вакансии",letters:"Письма",applications:"Отклики",interviews:"Приглашения"};
      panel.replaceChildren(node("h3",{},"Карьерная статистика"),
        hint(`Прогресс в направлении «${TRACKS[trackKey()].name}» · ${coursePct()}%`),
        node("dl",{className:"career-metrics"},Object.entries(labels).map(([key,label])=>
          node("div",{},node("dt",{},label),node("dd",{},key==="average"?pct(data.counts[key]):data.counts[key])))),
        node("h4",{},"Знания по технологиям"),
        data.skills.length ? node("ul",{},data.skills.map(row=>node("li",{},`${row.skill.name} · ${pct(row.skill.percent)}`))) : hint("Пока нет проверенных навыков."),
        node("h4",{},"История тестирования"),
        data.history.length ? group(data.history.map(item=>btn(`${item.title} · ${pct(item.score)}`,()=>openAttempt(item.id,item.title)))) : hint("Пока нет завершённых тестов."),
        node("h4",{},"Навыки в актуальных вакансиях"),
        data.demand.length ? node("ul",{},data.demand.map(skill=>node("li",{},`${skill.name} · ${skill.vacancies}`))) : hint("Пока нет актуальных вакансий с размеченными навыками."));
      panel.scrollIntoView({block:"start"});
    }catch(error){panel.append(errorMsg(error.message));}
  }

  return {views,node,btn,hint,errorMsg,group,card,list,title,field,input,textarea,val,num,select,check,desc,status,link,submit,shell,cursorPage,jobOptions,beginAttempt,beginPractice,openAttempt,
    tracks,levels,work,markets,salaryPeriods,kinds,translated,fmtDate};
})();
