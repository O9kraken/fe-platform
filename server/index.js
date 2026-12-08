import app from "./app.js";
import { migrate } from "./db.js";
import { seedAdmin } from "./auth.js";
import { initializePublicVacancies } from "./sources/sync.js";

const port = process.env.PORT || 3000;
await migrate();
await seedAdmin();
app.listen(port, () => {
  console.log(`Платформа запущена: http://localhost:${port}`);
  if (process.env.NODE_ENV === "production") initializePublicVacancies().catch(() => {
    console.error("Не удалось выполнить первичный импорт вакансий");
  });
});
