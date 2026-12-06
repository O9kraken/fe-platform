/* Optional interview exercises preserve the denominator of existing course progress. */
EX.push(
  {
    id:"interview-latest-response",l:"js7",optional:true,t:"Каким ответом обновлять поиск?",mode:"js",
    task:"Напиши <code>isLatest(latestId, response)</code>. Принимай результат только если <code>response.id</code> совпал с идентификатором последнего запроса и <code>response.ok === true</code>. Сигнатура останется простой, а вызывающий код сможет игнорировать устаревшие и неуспешные ответы.",
    files:{js:"function isLatest(latestId, response) {\n  // проверь номер запроса и результат\n}\n"},
    hints:["Проверяй номер строгим сравнением.","У неуспешного запроса может быть правильный номер."],
    tests:[
      ["Актуальный успешный ответ","return isLatest(3, {id: 3, ok: true}) === true"],
      ["Запоздавший ответ","return isLatest(3, {id: 2, ok: true}) === false"],
      ["Ошибка актуального запроса","return isLatest(3, {id: 3, ok: false}) === false"],
      ["Строковый номер отличается","return isLatest(3, {id: '3', ok: true}) === false"],
    ],
    sol:{js:"function isLatest(latestId, response) {\n  return response.id === latestId && response.ok === true;\n}"},
  },
  {
    id:"interview-dedupe-events",l:"be-test",optional:true,t:"Повтор события не создаёт дубликат",mode:"js",
    task:"Напиши <code>latestEvents(events)</code>. Для каждого <code>id</code> верни событие с максимальной <code>revision</code>, сохраняя порядок первого появления разных идентификаторов. При одинаковой версии оставляй первое событие. Входной массив должен остаться прежним.",
    files:{js:"function latestEvents(events) {\n  // собери последнюю версию для каждого id\n}\n"},
    hints:["Ключ Map — идентификатор события.","Обновление существующего ключа Map не меняет его место."],
    tests:[
      ["Пустая очередь","return latestEvents([]).length === 0"],
      ["Поздняя доставка старой версии","const a = latestEvents([{id:'x',revision:2},{id:'x',revision:1}]); return a.length === 1 && a[0].revision === 2"],
      ["Порядок разных записей","const a = latestEvents([{id:'x',revision:1},{id:'y',revision:2},{id:'x',revision:3}]); return a.map(x=>x.id).join() === 'x,y' && a[0].revision === 3"],
      ["Равные версии","const a = latestEvents([{id:'x',revision:1,text:'первый'},{id:'x',revision:1,text:'второй'}]); return a[0].text === 'первый'"],
    ],
    sol:{js:"function latestEvents(events) {\n  const latest = new Map();\n  for (const event of events) {\n    const previous = latest.get(event.id);\n    if (!previous || previous.revision < event.revision) latest.set(event.id, event);\n  }\n  return [...latest.values()];\n}"},
  },
  {
    id:"interview-form-versions",l:"fs-integration",optional:true,t:"Защита черновика от перезаписи",mode:"js",
    task:"Реализуй <code>saveDraft(saved, request)</code>. Если <code>request.expectedVersion</code> совпадает с <code>saved.version</code>, верни новый объект <code>{ text, version }</code> с текстом запроса и увеличенной версией. При конфликте верни <code>null</code>. Исходный черновик не меняй. Теперь перенеси эту идею на HTTP API и объясни, почему проверка и запись в БД должны быть одним действием.",
    files:{js:"function saveDraft(saved, request) {\n  // если версия изменилась, верни конфликт\n}\n"},
    hints:["Версия описывает исходное состояние, которое видел клиент.","Конфликт не означает, что исходный текст нужно удалить."],
    tests:[
      ["Совпадение версии","const r=saveDraft({text:'до',version:2},{text:'после',expectedVersion:2}); return r.text==='после' && r.version===3"],
      ["Старое состояние клиента","return saveDraft({text:'новый',version:3},{text:'старый',expectedVersion:2})===null"],
      ["Не мутирует исходную запись","const a=Object.freeze({text:'до',version:2}); saveDraft(a,{text:'после',expectedVersion:2}); return a.text==='до' && a.version===2"],
    ],
    sol:{js:"function saveDraft(saved, request) {\n  if (saved.version !== request.expectedVersion) return null;\n  return { text: request.text, version: saved.version + 1 };\n}"},
  }
);
