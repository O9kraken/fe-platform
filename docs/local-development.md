# Локальный запуск ZERO/STACK

Подготовьте Node.js 22 или 24, npm и отдельную базу PostgreSQL. В Neon Functions используется Node.js 24.

```powershell
npm ci --ignore-scripts
Copy-Item .env.example .env
node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"
npm run dev
```

Скопируйте случайное значение в `JWT_SECRET`, задайте пароль администратора и проверьте `DATABASE_URL`. Для файлов резюме сгенерируйте другой ключ с `toString('base64')` и укажите в `RESUME_ENCRYPTION_KEY`. Открывайте [локальную платформу](http://localhost:3000/app).

Для временного PostgreSQL в Docker используйте отдельное имя контейнера.

```powershell
docker run --name zerostack-dev -e POSTGRES_PASSWORD=local-only -e POSTGRES_DB=zerostack -p 127.0.0.1:5432:5432 -d postgres:16
```

`npm test` выполняет проверки курса, HTTP, оценки и запуска изолированного JS. Чтобы включить сквозной тест, задайте `TEST_DATABASE_URL` для **отдельной базы**, которую допустимо наполнять тестовыми записями. GitHub Actions использует локальный контейнер PostgreSQL. `npm audit --omit=dev` проверяет известные уязвимости в установленных пакетах.

Ключи ИИ не нужны для входа, курса, импорта из открытых API, ручного добавления вакансий, тестов и ручных писем.
