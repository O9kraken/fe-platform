import { HttpError } from "./http.js";

export function rateLimit({ windowMs, max, key = req => req.ip }) {
  const entries = new Map();
  let nextSweep = 0;
  return (req, res, next) => {
    const now = Date.now();
    if (now >= nextSweep) {
      for (const [id, entry] of entries) if (entry.expires <= now) entries.delete(id);
      nextSweep = now + windowMs;
    }
    const id = key(req);
    let entry = entries.get(id);
    if (!entry || entry.expires <= now) {
      if (entries.size >= 10_000 && !entry) return next(new HttpError(429, "Слишком много запросов. Повторите позже."));
      entry = { count: 0, expires: now + windowMs };
      entries.set(id, entry);
    }
    if (++entry.count > max) {
      res.setHeader("Retry-After", String(Math.ceil((entry.expires - now) / 1000)));
      return next(new HttpError(429, "Слишком много запросов. Повторите позже."));
    }
    next();
  };
}

export function guardJson(req, res, next) {
  if (!["POST", "PUT", "PATCH", "DELETE"].includes(req.method)) return next();
  const origin = req.get("Origin");
  const expected = process.env.APP_ORIGIN || `${req.protocol}://${req.get("Host")}`;
  if (req.get("Sec-Fetch-Site") === "cross-site" || (origin && origin !== expected)) {
    return next(new HttpError(403, "Источник запроса не разрешён."));
  }
  if (!req.is("application/json")) return next(new HttpError(415, "Ожидается JSON."));
  next();
}
