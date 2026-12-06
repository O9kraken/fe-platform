import { pool } from "../server/db.js";
import { scheduledSync, syncSources } from "../server/sources/sync.js";

try {
  const slot = new Date();
  slot.setUTCMinutes(0,0,0);
  const options = { slot, retry: process.argv.includes("--retry") };
  const results = process.argv.includes("--now") ? await syncSources({ ...options, slot:new Date() }) : await scheduledSync(options);
  console.log(JSON.stringify({ results }));
  if (results.some(item => item.status === "error")) process.exitCode = 1;
} finally {
  await pool.end();
}
