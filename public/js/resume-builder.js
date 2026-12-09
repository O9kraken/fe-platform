const FORMAT_NAMES = {remote:"Удалённо",office:"Офис",hybrid:"Гибрид"};
const LEVEL_NAMES = {junior:"Junior",middle:"Middle",senior:"Senior"};
const CHECKLISTS = [
  ["GitHub",[
    ["github-pinned","Закрепил репозитории, которые подтверждают навыки для выбранной роли."],
    ["github-readme","В README описал задачу, свой вклад и команды запуска."],
    ["github-clean","Проверил чистый клон и убедился, что в репозитории нет секретов и личных данных."],
  ]],
  ["Портфолио",[
    ["portfolio-links","Проверил ссылки на демо и репозитории без входа в свой аккаунт."],
    ["portfolio-results","По каждому проекту могу показать результат, объяснить решения и назвать ограничения."],
    ["portfolio-mobile","Проверил основные сценарии с клавиатуры и на узком экране."],
  ]],
];

const clean = value => typeof value === "string" ? value.trim() : "";

function webLink(value) {
  try {
    const url=new URL(value);
    return ["http:","https:"].includes(url.protocol) && !url.username && !url.password ? url.href : "";
  } catch { return ""; }
}

export function formatResume(profile, {contact="",includeSalary=false,skills=[],projects=[]}={}) {
  const lines=values=>values.map(clean).filter(Boolean).join("\n");
  const section=(title,body)=>body ? `${title}\n${body}` : "";
  const salary=includeSalary && Number.isFinite(profile.salary) && profile.salary>=0 && /^[A-Z]{3}$/.test(profile.currency || "") ?
    `Зарплатные ожидания: ${profile.salary.toLocaleString("ru-RU")} ${profile.currency}` : "";
  const github=webLink(profile.github), portfolio=webLink(profile.portfolio);
  const academic=projects.map(project=>{
    const url=webLink(project.url);
    return url && clean(project.title) ? `${project.title.trim()}${clean(project.stack) ? ` · ${project.stack.trim()}` : ""}\n${url}` : "";
  }).filter(Boolean).join("\n\n");
  return [
    lines([profile.name,profile.position,LEVEL_NAMES[profile.level]]),
    lines([contact,github && `GitHub: ${github}`,portfolio && `Портфолио: ${portfolio}`]),
    section("Навыки",[...new Set(skills.map(clean).filter(Boolean))].join(", ")),
    section("Коммерческий опыт",lines([
      Number.isInteger(profile.experienceMonths) && profile.experienceMonths>0 ? `Опыт: ${profile.experienceMonths} мес.` : "",profile.commercialProjects,
    ])),
    section("Личные проекты",clean(profile.personalProjects)),
    section("Учебные проекты",academic),
    section("Образование",clean(profile.education)),
    section("Иностранные языки",clean(profile.languages)),
    lines([FORMAT_NAMES[profile.workFormat],salary]),
  ].filter(Boolean).join("\n\n");
}

function downloadResume(text) {
  const url=URL.createObjectURL(new Blob([text,"\n"],{type:"text/plain;charset=utf-8"}));
  const link=document.createElement("a");
  link.href=url;
  link.download="resume.txt";
  link.click();
  setTimeout(()=>URL.revokeObjectURL(url),2000);
}

function printResume(text) {
  document.querySelector(".resume-print-sheet")?.remove();
  const sheet=document.createElement("article");
  sheet.className="resume-print-sheet";
  sheet.textContent=text;
  document.body.append(sheet);
  document.body.classList.add("resume-printing");
  const cleanup=()=>{ sheet.remove(); document.body.classList.remove("resume-printing"); };
  window.addEventListener("afterprint",cleanup,{once:true});
  try { window.print(); }
  catch(error) { window.removeEventListener("afterprint",cleanup); cleanup(); throw error; }
}

export async function openResumeBuilder(region,readProfile,skillOptions) {
  const {node, btn, card, check, field, group, hint, input, status, textarea}=Career;
  const current=region.querySelector("[data-resume-builder]");
  if(current){ current.querySelector("h3").focus(); return; }

  const heading=node("h3",{tabindex:-1},"Конструктор резюме");
  const panel=card(heading,status("Загружаю черновик…"));
  panel.dataset.resumeBuilder="";
  region.insertBefore(panel,region.children[1]);
  heading.focus();
  try {
    const draft=await api("GET","/api/candidate/resume-draft");
    if(!panel.isConnected) return;
    const contact=input("resumeContact",draft.contact || "",{maxlength:180,placeholder:"Email или username"});
    const salary=check("resumeSalary","Включить зарплатные ожидания",draft.includeSalary===true);
    const projectChoices=ACADEMY_PROJECTS.flatMap(project=>{
      const state=Store.get(projectDocument(project));
      const url=safeProjectUrl(state.url);
      return url ? [{...project,url,...projectProgress(project,state)}] : [];
    });
    const selected=new Set(draft.projects || []);
    const projectFields=projectChoices.map(project=>({project,element:check(`resume-${project.id}`,`${project.title} · ${project.done} из ${project.total} этапов`,selected.has(project.id))}));
    const selectedProjects=()=>projectFields.filter(({element})=>element.querySelector("input").checked).map(({project})=>project);
    const completed=new Set(draft.checks || []);
    const checkFields=CHECKLISTS.map(([title,items])=>[title,items.map(([id,label])=>check(id,label,completed.has(id)))]);
    const editor=textarea("resumeDraft","",16000);
    editor.className="resume-editor";
    const message=status();
    const generate=()=>{
      const profile=readProfile();
      const skills=skillOptions.filter(option=>profile.skills.includes(option.slug)).map(option=>option.name);
      return formatResume(profile,{contact:contact.value,includeSalary:salary.querySelector("input").checked,skills,projects:selectedProjects()});
    };
    editor.value=typeof draft.text === "string" ? draft.text : generate();
    let replacedText;
    const restore=btn("Вернуть предыдущий текст",()=>{
      editor.value=replacedText;
      restore.hidden=true;
      editor.focus();
    });
    restore.hidden=true;
    function replaceText(text){
      replacedText=editor.value;
      editor.value=text;
      restore.hidden=text===replacedText;
      editor.focus();
    }
    function exportText(){
      const text=editor.value.trim();
      if(!text) throw new Error("Добавь текст резюме перед экспортом.");
      return text;
    }
    const save=btn("Сохранить черновик",async()=>{
      await api("PUT","/api/candidate/resume-draft",{
        text:editor.value,contact:contact.value,includeSalary:salary.querySelector("input").checked,
        projects:selectedProjects().map(project=>project.id),
        checks:checkFields.flatMap(([,items])=>items.map(item=>item.querySelector("input")).filter(item=>item.checked).map(item=>item.name)),
      });
      message.textContent="Черновик и чек-листы сохранены.";
    },"sm cta");
    const storedText=clean(readProfile().resumeText);
    panel.replaceChildren(heading,
      field("Контакт для связи",contact),salary,
      node("fieldset",{className:"career-card"},node("legend",{},"Учебные проекты для резюме"),
        projectFields.length ? projectFields.map(({element})=>element) : hint("Чтобы добавить учебный проект, сохрани ссылку на свою работу в его карточке."),
        node("a",{href:"#projects"},"Открыть проекты")),
      group(btn("Собрать из профиля",()=>replaceText(generate())),
        storedText ? btn("Вставить текст резюме из профиля",()=>replaceText(clean(readProfile().resumeText))) : null,restore),
      field("Текст резюме",editor),
      group(save,btn("Копировать",async()=>{
        const text=exportText();
        try {
          await navigator.clipboard.writeText(text);
          message.textContent="Резюме скопировано.";
        } catch {
          editor.focus();
          editor.select();
          message.textContent="Текст выделен для ручного копирования.";
        }
      }),btn("Скачать TXT",()=>downloadResume(exportText())),btn("Печать / PDF",()=>printResume(exportText()))),
      message,
      node("div",{className:"career-grid"},checkFields.map(([title,items])=>node("fieldset",{className:"career-card"},node("legend",{},title),items))),
    );
  } catch(error) {
    panel.remove();
    throw error;
  }
}
