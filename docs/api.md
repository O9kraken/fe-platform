# API ZERO/STACK

Вход и регистрация устанавливают JWT в cookie `fe_session`. Для POST, PUT, PATCH и DELETE используется JSON и запрос со своего origin. Ошибки API возвращают объект с полем `error`.

| Метод и путь | Назначение |
|---|---|
| `POST /api/auth/register`, `/login`, `/logout` | Аккаунт и сессия |
| `GET/PATCH /api/me`, `POST /api/me/password` | Текущий аккаунт |
| `GET /api/docs`, `GET/PUT /api/docs/:name` | Существующие учебные документы |
| `GET /api/vacancies`, `/options`, `/:id` | Актуальные вакансии, доступные фильтры, карточка |
| `GET /api/vacancies?sort=relevance` | Ранжирование по точному названию, совпадению в названии, компании и затем в описании. Другие значения `sort` включают `newest`, `oldest`, `salary`, `salary_asc`, `experience`, `closing`, `company`, `matches` |
| `GET /api/vacancies?market=ru` | Российский рынок. `market=international` выбирает международные ленты. При равной релевантности российские вакансии показываются раньше |
| `GET /api/vacancies?sort=salary&currency=USD&salaryPeriod=annual` | Сортировка по верхней известной границе вилки в выбранной валюте и за выбранный период. `salaryPeriod` принимает `hourly`, `weekly`, `fortnightly`, `monthly`, `annual`, `unspecified`. При запросе зарплатной сортировки без периода сравниваются записи с неизвестным периодом |
| `GET /api/vacancies/saved`, `PUT /api/vacancies/:id/saved` | Избранное. PUT принимает `{"saved":true}` или `false` в поле saved |
| `GET/PUT /api/candidate` | Профиль, заявленные навыки, сведения о тестах |
| `GET/PUT/DELETE /api/candidate/resume` | Файл резюме. PUT принимает `name` и `contents` в base64 |
| `GET/PUT /api/candidate/resume-draft` | Личный черновик с полями `text`, `contact`, `includeSalary`, `projects` и `checks`. Текст до 16 000 символов. Хранится отдельно от профиля, загруженного файла и текста для подготовки писем |
| `GET/POST /api/assessment/vacancies/:id` | История и начало или возобновление попытки |
| `GET /api/assessment/competencies?direction=frontend` | Основные навыки направления, связанные уроки и задания, уровни тренировки, незавершённая тренировка и последний результат текущего пользователя. Допустимые направления `frontend`, `backend`, `fullstack` |
| `POST /api/assessment/practice/:skill` | Самостоятельная тренировка по навыку. Тело запроса `{ "level": "junior" }`, доступны `junior`, `middle` и `senior` при наличии опубликованных вопросов. Возвращает открытую тренировку по этому навыку или создаёт новую |
| `GET /api/assessment/attempts/:id` | Попытка текущего пользователя |
| `PUT /api/assessment/attempts/:id/answers` | `questionId` и `option` с индексом от 0 либо решение в `code` |
| `POST /api/assessment/attempts/:id/finish` | Итог и рекомендации. Повтор возвращает сохранённый результат |
| `GET/PUT /api/letters/:vacancyId` | История и ручное сохранение письма |
| `POST /api/letters/:vacancyId/generate` | ИИ-черновик после теста. Нужен `consent: true` |
| `GET /api/applications`, `PUT /api/applications/:vacancyId` | Отклики и ручное изменение статуса |
| `PATCH /api/applications/:vacancyId/note`, `GET /api/applications/:vacancyId/events` | Заметка и история |
| `GET /api/career-stats` | Личная статистика и навыки из актуальных вакансий |
| `POST /api/ai` | Поток текста для учебного наставника |

Каталог принимает `q`, `direction`, `seniority`, `workFormat`, `location`, `source`, `skills` через запятую, `days`, `experience` в месяцах, `minSalary`, `currency`, `sort` и `offset`. Фильтрация и сортировка по сумме требуют валюту. Пагинация каталога возвращает `next` для следующего `offset`. Остальные списки с `next` принимают курсор `after`. Карточка закрытой, просроченной или недоступной по правам вакансии в каталоге возвращает 404.

Форматы письма — `telegram`, `standard`, `extended`. Тон — `business`, `neutral`, `confident`. Языки — `ru`, `en`. Параметр `includeTest` отдельно разрешает добавление подтверждённых в тесте тем. До завершения тестирования запись письма и статус отправленного отклика защищены серверной проверкой. Минимальный порог по умолчанию отсутствует.

## Административные маршруты

| Метод и путь | Назначение |
|---|---|
| `GET/POST /api/admin/sources`, `PATCH /api/admin/sources/:id` | Реестр и настройки |
| `PUT /api/admin/sources/:id/permission` | Разрешение с основанием, допустимыми операциями и сроком хранения |
| `POST /api/admin/sources/:id/verify`, `/diagnostic`, `GET /api/admin/sources/:id/runs` | Проверка, диагностика и журнал источника |
| `GET/POST /api/admin/vacancies`, `PUT /api/admin/vacancies/:id` | Модерация вакансий |
| `GET/PUT /api/admin/career/settings` | Часы обработки в UTC и минимальный балл готовности |
| `PATCH /api/admin/career/settings/ai` | Установить дневной лимит запросов и бюджет токенов в пределах серверной квоты |
| `GET/POST /api/admin/career/questions`, `PUT /api/admin/career/questions/:id` | Банк вопросов и версии |
| `GET/POST /api/admin/career/drafts`, `PATCH /api/admin/career/drafts/:id` | ИИ-черновики и их проверка |
| `GET /api/admin/career/runs`, `/audit` | Журналы фоновых и административных действий |
| `GET /api/ai/status`, `POST /api/ai/status` | Счётчики и диагностический вызов действующих провайдеров |

Маршруты профиля, резюме, результатов и откликов определяют владельца по сессии. Параметр ID пользователя для этих операций отсутствует.
