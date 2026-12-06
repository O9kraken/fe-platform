import { defineConfig } from "@neon/config/v1";

export default defineConfig({
  functions: {
    vacancysync: { name: "ZERO/STACK — синхронизация", source: "./functions/vacancy-sync/index.js" },
    telegramingest: { name: "ZERO/STACK — события Telegram", source: "./functions/telegram-ingest/index.js" },
  },
  triggers: {
    "vacancy-schedule": { type: "schedule", function: "vacancysync", cron: "0 * * * *" },
    "vacancy-retries": { type: "schedule", function: "vacancysync", cron: "30 * * * *", functionPath: "/retry" },
  },
});
