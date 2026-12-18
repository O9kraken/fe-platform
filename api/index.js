// Vercel invokes the existing Express router. Keep schema changes and jobs
// out of the request path. Render still uses server/index.js.
export { default } from "../server/app.js";
