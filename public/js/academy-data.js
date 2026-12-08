/* Каталог группирует существующие уроки. Отметки хранятся по LES[id], как в маршруте. */
const ACADEMY_CATEGORIES = {foundation:"Фундамент", frontend:"Frontend", backend:"Backend", fullstack:"Fullstack", career:"Профессия"};
const ACADEMY_LEVELS = {start:"С нуля", basic:"Базовый", applied:"Прикладной"};
const ACADEMY_COURSES = [
  {id:"web-start", title:"Старт в веб-разработке", mark:"WWW", category:"foundation", level:"start", hours:[6,10],
    about:"Файлы, браузер, устройство веба, редактор, терминал и первые коммиты.", needs:[],
    outcomes:["Разобрать адрес и увидеть запрос в DevTools", "Подготовить рабочую папку и сохранить историю в Git"],
    modules:[["Браузер и веб",["web"]],["Рабочие инструменты",["tools"]]], project:"tools"},
  {id:"html-css", title:"HTML и адаптивная вёрстка", mark:"HTML", category:"frontend", level:"start", hours:[26,40],
    about:"Документ, семантика, формы, CSS, Flexbox, Grid и адаптивные страницы.", needs:["web-start"],
    outcomes:["Сверстать документ с понятной структурой и формой", "Собрать адаптивную страницу из блоков и проверить разные ширины"],
    modules:[["Разметка",["html1","html2","html3"]],["Стили и сетки",["css1","css2","css3","css4"]]], project:"css4"},
  {id:"javascript", title:"JavaScript в браузере", mark:"JS", category:"frontend", level:"basic", hours:[28,44],
    about:"От первой переменной до событий, запросов и модульного приложения.", needs:["web-start","html-css"],
    outcomes:["Работать с функциями, массивами и объектами", "Обрабатывать события и показывать данные сетевого запроса"],
    modules:[["Синтаксис и данные",["js1","js2","js3","js4"]],["Интерфейс и сеть",["js5","js6","js7"]]], project:"js6"},
  {id:"react", title:"TypeScript и React", mark:"TSX", category:"frontend", level:"basic", hours:[28,46],
    about:"Типы, компоненты, формы, эффект, роутинг и состояние.", needs:["javascript"],
    outcomes:["Описать типы входных данных и результата", "Связать компоненты, маршруты и запросы в работающем React-интерфейсе"],
    modules:[["Типы и компоненты",["ts","react1","react2"]],["Запросы и архитектура интерфейса",["react3","react4","react5","projA"]]], project:"projA"},
  {id:"next", title:"Next.js и качество интерфейса", mark:"NEXT", category:"frontend", level:"applied", hours:[22,36],
    about:"Маршруты, данные, SEO, тесты, производительность и доступность.", needs:["react"],
    outcomes:["Спроектировать маршруты и загрузку данных", "Проверить основные сценарии интерфейса, метаданные и доступность"],
    modules:[["Приложение Next.js",["next1","next2"]],["Качество",["testing","perf","projB"]]], project:"projB"},
  {id:"node-api", title:"Node.js и REST API", mark:"API", category:"backend", level:"basic", hours:[22,36],
    about:"Среда Node.js, HTTP, Express, маршруты, middleware и CRUD.", needs:["javascript"],
    outcomes:["Реализовать API с валидацией и понятными HTTP-ответами", "Проверить сценарий от запроса до ошибки"],
    modules:[["Сервер и протокол",["node1","http"]],["Приложение Express",["express1","express2","be-proj1"]]], project:"be-proj1"},
  {id:"postgres", title:"SQL и PostgreSQL", mark:"SQL", category:"backend", level:"basic", hours:[19,31],
    about:"Выборки, JOIN, схема данных, запросы из Node.js и ORM.", needs:["web-start"],
    outcomes:["Собрать данные из связанных таблиц", "Спроектировать схему и использовать запросы из приложения"],
    modules:[["Запросы и схема",["sql1","sql2","sql3"]],["Данные в приложении",["pg-node","orm"]]], project:"pg-node"},
  {id:"server-design", title:"Аккаунты и архитектура API", mark:"AUTH", category:"backend", level:"applied", hours:[29,45],
    about:"Вход, права доступа, тесты, кэш, WebSocket и фоновые задачи.", needs:["node-api","postgres"],
    outcomes:["Проверять права на сервере и покрывать их тестами", "Выбрать подход к кэшированию и фоновым операциям"],
    modules:[["Доступ и безопасность",["auth","security","be-test"]],["Бэкенд в эксплуатации",["arch","cache","realtime","be-proj2"]]], project:"be-proj2"},
  {id:"delivery", title:"Linux, Docker и выпуск", mark:"CI", category:"backend", level:"basic", hours:[12,20],
    about:"Командная строка, процессы, контейнеры, CI и запуск приложения.", needs:["web-start"],
    outcomes:["Исследовать состояние процесса и порта", "Собрать воспроизводимый запуск приложения и проверить его в CI"],
    modules:[["Среда выполнения",["be-linux","docker"]],["Выпуск и наблюдаемость",["deploy"]]], project:"deploy"},
  {id:"integrated-app", title:"Fullstack-приложение", mark:"APP", category:"fullstack", level:"applied", hours:[18,30],
    about:"Связь интерфейса с API, серверные возможности Next.js и личный кабинет.", needs:["react","node-api","postgres"],
    outcomes:["Связать пользовательское действие с записью в базе", "Проверить один полный сценарий, включая доступ по роли"],
    modules:[["Интеграция слоёв",["fs-integration","fs-next-api"]],["Итоговая разработка",["fs-proj"]]], project:"fs-proj"},
  {id:"job-start", title:"Подготовка к первой работе", mark:"CV", category:"career", level:"applied", hours:[12,20],
    about:"Портфолио, командная работа и подготовка к Junior-собеседованиям.", needs:[],
    outcomes:["Оформить проект и объяснить свои решения", "Подготовить портфолио и индивидуальный план откликов"],
    modules:[["Подготовка проекта",["polish"]],["Собеседования по направлениям",["career","be-career","fs-career"]]], project:"career"},
];

const academyCourse = id => ACADEMY_COURSES.find(course => course.id === id);
const academyLessons = course => course.modules.flatMap(([, ids]) => ids);
const academyLessonCourse = id => ACADEMY_COURSES.find(course => academyLessons(course).includes(id));

function academyProgress(course, state, progress, exercises) {
  const ids = academyLessons(course);
  const tasks = new Set();
  let done = 0, total = 0;
  for (const id of ids) {
    const lesson = progress(id, state);
    done += lesson.d;
    total += lesson.t;
    for (const task of exercises(id)) tasks.add(task.id);
  }
  return {done, total, tasks:tasks.size, percent:Math.floor(done / total * 100), status:done === total ? "complete" : done ? "started" : "new"};
}

function nextStudyStep(ids, state, lessons, exercises, progress) {
  for (const [index,id] of ids.entries()) {
    const w = lessons[id];
    const base = {n:index+1,id};
    const topic = w.learn.findIndex((_,i)=>!state.c[`${id}_l${i}`]);
    if(topic !== -1) return {...base,section:"topic",topic,label:w.learn[topic]};
    const ex = exercises(id).find(item=>!item.optional && !state.ex[item.id]?.passed &&
      (item.prerequisites || []).every(required=>progress(required,state).d>0));
    if(ex) return {...base,section:"practice",ex,label:ex.t};
    if(!state.c[`${id}_do`]) return {...base,section:"project",label:w.do};
    if(!state.c[`${id}_ck`]) return {...base,section:"project",label:w.check};
  }
  return null;
}
