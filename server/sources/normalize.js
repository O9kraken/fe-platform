import { z } from "zod";
import { httpsUrl, optionalText, parse, textField } from "../http.js";

const direction = z.enum(["frontend", "backend", "fullstack"]).nullish();
const seniority = z.enum(["junior", "middle", "senior"]).nullish();
const format = z.enum(["remote", "office", "hybrid"]).nullish();
const date = z.iso.datetime({ offset: true }).nullish();
const url = z.string().max(1200).nullish().transform(value => value ? httpsUrl(value)?.href || null : null);
function canonicalEmployerUrl(value) {
  const parsed=value && httpsUrl(value);
  if (!parsed) return null;
  for (const key of [...parsed.searchParams.keys()]) {
    if (/^utm_/i.test(key) || ["gclid","fbclid","yclid"].includes(key.toLowerCase())) parsed.searchParams.delete(key);
  }
  parsed.hash="";
  parsed.searchParams.sort();
  return parsed.href;
}
const salary = z.number().finite().min(0).max(10 ** 12).nullish();
const skill = z.object({ slug: z.string().regex(/^[a-z][a-z0-9-]{0,47}$/), required: z.boolean() });
const fields = z.object({
  title: textField(240), company: optionalText(160), direction, seniority,
  market: z.enum(["ru","international"]).nullish(),
  salaryMin: salary, salaryMax: salary, currency: z.string().regex(/^[A-Z]{3}$/).nullish(),
  salaryPeriod: z.enum(["hourly", "weekly", "fortnightly", "monthly", "annual"]).nullish(),
  experienceMonths: z.number().int().min(0).max(720).nullish(), experienceText: optionalText(160),
  workFormat: format, location: optionalText(160), description: optionalText(10000), responsibilities: optionalText(6000),
  contact: optionalText(500), originalUrl: url, employerUrl: url.transform(canonicalEmployerUrl), applyUrl: url,
  publishedAt: date, expiresAt: date, status: z.enum(["active", "closed", "review", "archived"]).default("review"),
  skills: z.array(skill).max(40).default([]),
}).refine(value => value.salaryMin == null || value.salaryMax == null || value.salaryMin <= value.salaryMax);

export function vacancyFields(raw) { return parse(fields, raw); }

const feed = z.object({
  items: z.array(z.object({
    id: textField(200), revision: z.number().int().nonnegative(),
    vacancy: fields,
  })).max(100),
  nextCursor: textField(300).nullish(),
});

export function parseFeed(data) { return parse(feed, data); }
