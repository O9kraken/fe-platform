import { z } from "zod";

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function parse(schema, input) {
  const result = schema.safeParse(input);
  if (!result.success) throw new HttpError(400, `Проверьте поле «${result.error.issues[0]?.path.join(".") || "данные"}».`);
  return result.data;
}

export const identifier = z.string().regex(/^[1-9]\d{0,14}$/);
export const textField = max => z.string().trim().min(1).max(max);
export const optionalText = max => z.string().trim().max(max).nullish().transform(value => value || null);
export const handle = fn => (req, res, next) => Promise.resolve(fn(req, res)).catch(next);

export function httpsUrl(value) {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password || url.port) return null;
    return url;
  } catch {
    return null;
  }
}
