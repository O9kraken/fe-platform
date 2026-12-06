import { attachDatabasePool } from "@neon/functions";
import { pool } from "../server/db.js";

attachDatabasePool(pool, {
  onUnexpectedError(error) {
    console.error("Сбой подключения фоновой функции", error.code || "database_error");
  },
});
