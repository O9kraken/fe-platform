(() => {
  const {node,btn,hint,errorMsg,group,card,list,field,input,textarea,val,num,select,check,desc,status,link,submit,shell,
    cursorPage,jobOptions,tracks,levels,work,kinds,translated,fmtDate}=Career;
  const categories=[["vacancies","Вакансии"],["interviews","Вопросы для собеседований"],["tests","Технические тесты"],
    ["practice","Практические задачи"],["education","Образовательные материалы"],["news","Новости технологий"],["mixed","Смешанный контент"]];
  const sourceStates=[["active","Активен"],["disabled","Отключён"],["pending","Ожидает проверки"],
    ["permission_required","Требуется разрешение"],["unavailable","Недоступен"],["sync_error","Ошибка синхронизации"]];
  const vacancyStates=[["review","На модерации"],["active","Активна"],["closed","Закрыта"],["archived","В архиве"]];
  const moscowDate = value => value ? new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Moscow",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(value)) : "";
  let section="sources";

  Career.views.sources=async function administration(){
    const region=shell("sources","Администрирование карьеры");
    const controls=[
      ["sources","Источники информации",showSources],["vacancies","Вакансии",showVacancies],["questions","Банк вопросов",showQuestions],
      ["drafts","Учебные черновики",showDrafts],["settings","Расписание и допуск",showSettings],
      ["runs","Журнал синхронизаций",showRuns],["audit","Журнал действий",showAudit],["ai","Лимиты ИИ",showAI],
    ];
    const body=node("div",{className:"career-view"});
    region.append(group(controls.map(([id,label])=>btn(label,()=>{section=id;return Career.views.sources();},id===section?"sm cta":"sm ghost"))),body);
    try { await controls.find(([id])=>id===section)[2](body); }
    catch(error) { body.replaceChildren(errorMsg(error.message)); }
  };

  async function showSources(body){
    const form=node("form",{className:"career-filter"},
      field("Платформа",select("adapter",[["telegram","Telegram"],["partner_feed","Партнёрская JSON‑лента"]],"telegram")),
      field("Адрес",input("address","",{required:true,maxlength:1000,placeholder:"@username, ссылка или ID"})),
      field("Название",input("name","",{maxlength:120})),
      field("Категория",select("category",categories,"","Определить автоматически")));
    submit(form,async()=>{
      const payload={adapter:val(form,"adapter"),address:val(form,"address")};
      for(const field of ["name","category"]) if(val(form,field)) payload[field]=val(form,field);
      await api("POST","/api/admin/sources",payload);
      await Career.views.sources();
    },"Добавить источник");
    const output=list(status("Загружаю источники…"));
    body.replaceChildren(form,output);
    await cursorPage(output,"/api/admin/sources",sourceCard,"Реестр пуст.");
  }

  function sourceCard(s){
    const path=`/api/admin/sources/${s.id}`;
    const metrics=s=>[
      ["Добавлен",fmtDate(s.created_at)],["Последний успех",fmtDate(s.last_success_at)],
      ["Публикации",s.publications_count],["Вакансии",s.vacancies_count],["Дубликаты",s.duplicates_count],
    ];
    const settings=node("form",{className:"career-grid"},
      field("Название",input("name",s.name,{required:true,maxlength:120})),
      field("Категория",select("category",categories,s.category)),
      field("Интервал, минут",input("syncInterval",s.sync_interval_minutes,{type:"number",min:60,max:10080,required:true})));
    submit(settings,async()=>{
      await api("PATCH",path,{name:val(settings,"name"),category:val(settings,"category"),syncInterval:num(settings,"syncInterval")});
      await Career.views.sources();
    });
    const permissions=node("form",{className:"career-form"},
      field("Основание и подтверждение разрешения",textarea("evidence",s.evidence||"",2000)),
      node("div",{className:"career-grid"},
        field("Срок хранения, дней",input("retention",s.retention_days||30,{type:"number",min:1,max:365,required:true})),
        field("Действует до",input("expiresAt",moscowDate(s.permission_expires_at),{type:"date"}))),
      check("collect","Получение материалов",s.can_collect),check("store","Хранение материалов",s.can_store),
      check("publish","Публикация на платформе",s.can_publish),check("contacts","Публикация контактов",s.can_publish_contacts),
      s.adapter==="partner_feed" ? check("ai","Передача разрешённых данных в ИИ",s.can_use_ai) : null);
    submit(permissions,async()=>{
      await api("PUT",path+"/permission",{evidence:val(permissions,"evidence"),retentionDays:num(permissions,"retention"),
        expiresAt:val(permissions,"expiresAt") ? new Date(`${val(permissions,"expiresAt")}T23:59:59+03:00`).toISOString() : null,
        ...Object.fromEntries(["collect","store","publish","contacts","ai"].map(key=>[key,Boolean(permissions.elements[key]?.checked)]))});
      await Career.views.sources();
    },"Сохранить разрешение");
    const output=node("div");
    return card(node("h3",{},s.name),hint([translated(sourceStates,s.status),translated(categories,s.category),s.kind].filter(Boolean).join(" · ")),
      group(link("Первоисточник",s.link)),node("dl",{className:"career-metrics"},metrics(s).map(([label,value])=>
        node("div",{},node("dt",{},label),node("dd",{},value)))),
      s.last_error ? hint(`Последняя ошибка: ${errorLabel(s.last_error)}`) : null,
      node("details",{},node("summary",{},"Настройки источника"),settings),
      node("details",{},node("summary",{},"Разрешения и сроки хранения"),permissions),
      group(btn("Проверить подключение",async()=>{
        await api("POST",path+"/verify",{});
        await Career.views.sources();
      }),btn("Диагностика",async()=>{
        const out=await api("POST",path+"/diagnostic",{});
        output.replaceChildren(hint(runLabels[out.status] || "Запуск завершён."));
      }),btn(s.enabled ? "Отключить" : "Включить",async()=>{
        await api("PATCH",path,{enabled:!s.enabled,archived:false});await Career.views.sources();
      }),btn(s.archived_at ? "Восстановить" : "Архивировать",async()=>{
        await api("PATCH",path,{archived:!s.archived_at,enabled:false});await Career.views.sources();
      }),btn("История",async()=>{
        const runs=await api("GET",path+"/runs");
        output.replaceChildren(...runs.map(runCard));
        if(!runs.length) output.append(hint("Запусков пока нет."));
      })),output);
  }

  async function showVacancies(body){
    const {skills}=await jobOptions();
    body.append(node("details",{className:"career-card"},node("summary",{},"Добавить вакансию работодателя"),vacancyForm({},skills)));
    body.append(node("details",{className:"career-card"},node("summary",{},"Разобрать текст вакансии с ИИ"),vacancyImport(skills)));
    const output=list(status("Загружаю…"));
    body.append(output);
    await cursorPage(output,"/api/admin/vacancies",v=>node("details",{className:"career-card"},
      node("summary",{},`${v.title} · ${translated(vacancyStates,v.status)}${v.current?"":" · скрыта из выдачи"}`),vacancyForm(v,skills)),"Вакансий пока нет.");
  }

  function vacancyImport(skills){
    const preview=node("div",{className:"career-view"});
    const form=node("form",{className:"career-form"},
      field("Оригинал на сайте работодателя",input("originalUrl","",{type:"url",maxlength:1200,required:true})),
      field("Текст одной вакансии",textarea("text","",6000)),
      hint("Уберите имена контактных лиц, телефоны и личные адреса. Вставьте исходный текст работодателя вне Telegram."),
      check("approved","Подтверждаю право передать этот текст настроенным провайдерам ИИ"));
    form.elements.text.required=true;
    form.elements.approved.required=true;
    submit(form,async(_,message)=>{
      message.textContent="Разбираю текст…";
      const draft=await api("POST","/api/admin/vacancies/extract",{
        text:val(form,"text"),originalUrl:val(form,"originalUrl"),approved:form.elements.approved.checked,
      });
      preview.replaceChildren(hint("Сверьте поля с первоисточником и заполните остальные перед сохранением."),vacancyForm(draft,skills));
      message.textContent="Черновик готов.";
    },"Подготовить черновик");
    return node("div",{className:"career-view"},form,preview);
  }

  const vacancyInputs=[
    ["title","Должность","title"],["company","Компания","company"],["location","Местоположение","location"],
    ["currency","Валюта","currency"],["originalUrl","Ссылка на публикацию","original_url"],["employerUrl","Ссылка работодателя","employer_url"],
    ["applyUrl","Страница отклика","apply_url"],["experienceText","Требуемый опыт","experience_text"],["contact","Разрешённый контакт","contact"],
  ];
  function vacancyForm(v,skills){
    const numeric=[["salaryMin","Зарплата от","salary_min"],["salaryMax","Зарплата до","salary_max"],["experienceMonths","Опыт, месяцев","experience_months"]];
    const dates=[["publishedAt","Дата публикации","published_at"],["expiresAt","Дата закрытия","expires_at"]];
    const form=node("form",{className:"career-form"},
      node("div",{className:"career-grid"},
        vacancyInputs.map(([name,label,key])=>field(label,input(name,v[key]||"",{required:name==="title",type:name.endsWith("Url")?"url":"text"}))),
        field("Направление",select("direction",tracks,v.direction,"Не указано")),field("Уровень",select("seniority",levels,v.seniority,"Не указан")),
        field("Формат",select("workFormat",work,v.work_format,"Не указан")),field("Состояние",select("status",vacancyStates,v.status||"review")),
        numeric.map(([name,label,key])=>field(label,input(name,v[key]??"",{type:"number",min:0,step:name==="experienceMonths"?1:0.01}))),
        dates.map(([name,label,key])=>field(label,input(name,moscowDate(v[key]),{type:"date"})))),
      field("Описание",textarea("description",v.description||"",10000)),field("Обязанности",textarea("responsibilities",v.responsibilities||"",6000)),
      field("Навыки",input("skills",(v.skills||[]).map(skill=>skill.required?skill.slug:`?${skill.slug}`).join(", "),{list:"career-skill-names",placeholder:"javascript, ?react"})),
      node("datalist",{id:"career-skill-names"},skills.map(skill=>node("option",{value:skill.slug},skill.name))),
      hint("Перечислите коды навыков через запятую. Знак ? обозначает дополнительный навык."),
      !v.source_id ? check("aiApproved","Оператор подтвердил право передавать эти данные вакансии ИИ",v.ai_approved) : null);
    submit(form,async()=>{
      const payload=Object.fromEntries([...vacancyInputs.map(([name])=>name),"direction","seniority","workFormat","description","responsibilities","status"]
        .map(name=>[name,val(form,name)||null]));
      for(const [name] of numeric) payload[name]=num(form,name);
      for(const [name] of dates) payload[name]=val(form,name)?new Date(`${val(form,name)}T${name==="expiresAt"?"23:59:59":"00:00:00"}+03:00`).toISOString():null;
      payload.currency=payload.currency?.toUpperCase()||null;
      payload.skills=val(form,"skills").split(",").map(value=>value.trim()).filter(Boolean)
        .map(value=>({slug:value.replace(/^\?/,""),required:!value.startsWith("?")}));
      payload.aiApproved=Boolean(form.elements.aiApproved?.checked);
      await api(v.id?"PUT":"POST",`/api/admin/vacancies${v.id?`/${v.id}`:""}`,payload);
      await Career.views.sources();
    });
    return form;
  }

  async function showQuestions(body){
    const {skills}=await jobOptions();
    body.append(node("details",{className:"career-card"},node("summary",{},"Добавить вопрос"),questionForm({},skills)));
    const output=list(status("Загружаю банк вопросов…"));
    body.append(output);
    await cursorPage(output,"/api/admin/career/questions",q=>node("details",{className:"career-card"},
      node("summary",{},`${q.skill} · ${q.prompt.slice(0,100)} · версия ${q.version}`),questionForm(q,skills)),"Вопросов пока нет.");
  }

  function questionForm(q,skills){
    const form=node("form",{className:"career-form"},
      node("div",{className:"career-grid"},
        field("Навык",select("skill",skills.map(skill=>[skill.slug,skill.name]),q.skill||"html")),
        field("Уровень",select("level",levels,q.level||"junior")),field("Тип",select("kind",kinds,q.kind||"choice")),
        field("Правильный вариант (номер с 1)",input("correct",(q.correct_index??0)+1,{type:"number",min:1,max:6})),
        field("Статус",select("status",[["draft","Черновик"],["published","Опубликован"],["archived","Архив"]],q.status||"draft"))),
      field("Вопрос",textarea("prompt",q.prompt||"",3000)),field("Варианты ответа, по одному на строку",textarea("options",q.options?.join("\n")||"",8000)),
      field("Пояснения к вариантам в том же порядке",textarea("distractors",q.distractors?.join("\n")||"",8000)),
      field("Разбор правильного ответа",textarea("explanation",q.explanation||"",2500)),
      field("Источник для проверки",input("reference",q.reference_url||"",{type:"url"})));
    submit(form,async()=>{
      const payload=Object.fromEntries(["skill","level","kind","prompt","explanation","status"].map(key=>[key,val(form,key)]));
      payload.correct=num(form,"correct")-1;
      payload.reference=val(form,"reference")||null;
      for(const key of ["options","distractors"]) payload[key]=val(form,key).split("\n").map(line=>line.trim()).filter(Boolean);
      await api(q.id?"PUT":"POST",`/api/admin/career/questions${q.id?`/${q.id}`:""}`,payload);
      await Career.views.sources();
    });
    return form;
  }

  async function showDrafts(body){
    const {skills}=await jobOptions();
    const available=[["questions","Вопросы"],["practice","Практические задания"],["analysis","Разбор результатов"],
      ["material","Учебный материал"],["plan","План подготовки"]];
    const form=node("form",{className:"career-filter"},
      field("Навык",select("skill",skills.map(skill=>[skill.slug,skill.name]),"html")),
      field("Уровень",select("level",levels,"junior")),field("Задача",select("kind",available,"material")));
    submit(form,async()=>{
      await api("POST","/api/admin/career/drafts",Object.fromEntries(["skill","level","kind"].map(key=>[key,val(form,key)])));
      await Career.views.sources();
    },"Создать черновик ИИ");
    body.append(form);
    const [items,requests]=await Promise.all([api("GET","/api/admin/career/drafts"),api("GET","/api/admin/career/learning-requests")]);
    if(requests.length) body.append(card(node("h3",{},"Запросы учеников"),group(requests.map(item=>
      btn(`${item.name} · ${item.requests}`,()=>{form.elements.skill.value=item.slug;form.elements.kind.value="material";form.scrollIntoView({block:"start"});})))));
    body.append(items.length ? list(items.map(item=>card(node("h3",{},item.data.title),hint(`${translated(available,item.kind)} · ${item.status}`),
      desc("Черновик",item.data.body),item.data.reviewChecks ? node("ul",{},item.data.reviewChecks.map(check=>node("li",{},check))) : null,
      item.status==="reviewed" && ["material","plan","practice"].includes(item.kind) ? materialForm(item) : null,
      group(btn("Отметить проверенным",async()=>{
        await api("PATCH",`/api/admin/career/drafts/${item.id}`,{status:"reviewed"});await Career.views.sources();
      }),btn("Архивировать",async()=>{
        await api("PATCH",`/api/admin/career/drafts/${item.id}`,{status:"archived"});await Career.views.sources();
      }))),)) : hint("Учебных черновиков пока нет."));
  }

  function materialForm(item){
    const form=node("form",{className:"career-form"},
      field("Заголовок для курса",input("title",item.data.title,{maxlength:160,required:true})),
      field("Проверенный материал",textarea("body",item.data.body,9000)));
    submit(form,async(_,message)=>{
      await api("PUT",`/api/admin/career/drafts/${item.id}/material`,{title:val(form,"title"),body:val(form,"body")});
      message.textContent="Материал опубликован.";
    },"Опубликовать материал");
    return form;
  }

  async function showSettings(body){
    const p=await api("GET","/api/admin/career/settings");
    const form=node("form",{className:"career-form"},
      field("Порог готовности, %",input("threshold",p.passing_score??"",{type:"number",min:0,max:100,placeholder:"Без порога"})),
      field("Часы синхронизации по Москве через запятую",input("hours",p.sync_hours_utc.map(hour=>(hour+3)%24).sort((a,b)=>a-b).join(", "),{required:true})));
    submit(form,async(inputForm,message)=>{
      const hours=val(form,"hours").split(",").map(value=>value.trim());
      if(hours.some(value=>!/^\d{1,2}$/.test(value)||Number(value)>23)) throw new Error("Укажите часы от 0 до 23.");
      await api("PUT","/api/admin/career/settings",{passingScore:num(form,"threshold"),syncHoursUtc:hours.map(value=>(Number(value)+21)%24)});
      message.textContent="Настройки сохранены.";
    });
    body.append(form);
  }

  const runLabels={queued:"В очереди",running:"Выполняется",ok:"Успешно",error:"Ошибка",skipped:"Пропущено"};
  const errors={processing_failed:"Не удалось обработать источник",connection_unavailable:"Подключение недоступно",
    execution_interrupted:"Прошлый запуск не завершился",source_state_unavailable:"Состояние источника недоступно"};
  const errorLabel=code=>errors[code]||"Неизвестная ошибка интеграции";
  function runCard(item){
    return card(hint(`${fmtDate(item.created_at)} · ${item.source||"Источник"} · ${item.mode==="diagnostic"?"Диагностика":"По расписанию"}`),
      node("p",{},runLabels[item.status]||"Состояние неизвестно"),item.error_code ? hint(errorLabel(item.error_code)) : null);
  }
  async function showRuns(body){
    const output=list(status("Загружаю…"));
    body.append(output);
    await cursorPage(output,"/api/admin/career/runs",runCard,"Запусков ещё не было.");
  }
  async function showAudit(body){
    const output=list(status("Загружаю…"));
    body.append(output);
    await cursorPage(output,"/api/admin/career/audit",entry=>card(node("p",{},`${entry.action} · ${entry.resource}`),
      hint(`${fmtDate(entry.created_at)} · ${entry.username||"Администратор"}`)),"Действий пока нет.");
  }
  async function showAI(body){
    const [stats,settings]=await Promise.all([api("GET","/api/ai/status"),api("GET","/api/admin/career/settings")]);
    const form=node("form",{className:"career-grid"},
      field("Дневной лимит запросов",input("requests",settings.ai_request_limit??"",{type:"number",min:1,max:10000,placeholder:"Лимит сервера"})),
      field("Дневной резерв токенов",input("tokens",settings.ai_token_limit??"",{type:"number",min:1000,max:10000000,placeholder:"Лимит сервера"})));
    submit(form,async()=>{
      await api("PATCH","/api/admin/career/settings/ai",{requestLimit:num(form,"requests"),tokenLimit:num(form,"tokens")});
      await Career.views.sources();
    });
    const output=list();
    body.append(
      hint(`Наставник сегодня · ${stats.usedToday} · общий лимит ${stats.globalLimit} запросов / ${stats.tokenLimit} токенов`),form,
      hint(stats.paid ? "Платные варианты разрешены конфигурацией сервера." : "Платные варианты отключены."),
      node("ul",{},stats.providers.map(p=>node("li",{},`${p.label} · ${p.model}`))),
      stats.tasks.length ? node("ul",{},stats.tasks.map(task=>node("li",{},`${task.task} · ${task.requests} запросов · резерв ${task.token_budget} токенов`))) : null,
      stats.providerUsage.length ? node("ul",{},stats.providerUsage.map(p=>node("li",{},`${p.provider} · ${p.attempts} попыток`))) : null,
      btn("Проверить подключённые модели",async()=>{
        const result=await api("POST","/api/ai/status",{});
        output.replaceChildren(...(result.test || []).map(p=>hint(`${p.label} · ${p.ok?"доступен":p.error}`)));
        if(!result.test?.length) output.append(hint("Нет доступных моделей или квота исчерпана."));
      }),output);
  }
})();
