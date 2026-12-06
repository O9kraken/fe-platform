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
  salaryMin: salary, salaryMax: salary, currency: z.string().regex(/^[A-Z]{3}$/).nullish(),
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

export function parseTelegramVacancy(source, publication) {
  const { text, date, permalink } = publication;
  const field = (label, max) => new RegExp(`^[^\\p{L}\\p{N}\\n]{0,8}(?:${label})[ \\t]*[:：][ \\t]*([^\\n]+)`,"imu")
    .exec(text)?.[1].trim().slice(0,max);
  const labelledTitle = field("вакансия|должность|позиция|position",240);
  const company = field("компания|работодатель|company",160);
  const firstLine = text.split("\n").map(line=>line.trim()).find(line=>line && !line.startsWith("#"));
  const candidate = firstLine?.length <= 180 && /\b(frontend|backend|fullstack|ui|developer)\b|разработчик|в[её]рстальщик/iu.test(firstLine)
    ? firstLine : null;
  const title = labelledTitle || (company || /#вакансия\b|#vacancy\b/iu.test(text) ? candidate : null);
  if (!title) return null;
  const status = /^(?:вакансия закрыта|#вакансиязакрыта|#closed)\s*$/imu.test(text) ? "closed" :
    labelledTitle && permalink && (company || source.category==="vacancies") ? "active" : "review";
  const workText=field("формат работы|формат|work format",100);
  const workFormat = /гибрид|hybrid/iu.test(workText||"") ? "hybrid" :
    /удал[её]н|remote/iu.test(workText||"") ? "remote" : /офис|office|on.?site/iu.test(workText||"") ? "office" : null;
  const location=field("локация|город|местоположение|location",160);
  const wage=field("зарплата|зарплатная вилка|salary",120);
  const direction=/\bfront[ -]?end\b|фронтенд/iu.test(title) ? "frontend"
    : /\bback[ -]?end\b|бэкенд|бекенд/iu.test(title) ? "backend"
    : /\bfull[ -]?stack\b|фулстек|фуллстек/iu.test(title) ? "fullstack" : null;
  const seniority=/\bjunior\b|джуниор/iu.test(title) ? "junior"
    : /\bmiddle\b|мидл/iu.test(title) ? "middle" : /\bsenior\b|сеньор/iu.test(title) ? "senior" : null;
  const currency=wage?.match(/RUB|₽|руб\.?/iu) ? "RUB" : wage?.match(/USD|\$/iu) ? "USD" : wage?.match(/EUR|€/iu) ? "EUR" : null;
  const numbers=currency && wage ? [...wage.matchAll(/(\d(?:[\d \u00a0\u202f]*\d)?(?:[.,]\d+)?)(?:\s*([kк](?!\p{L})|тыс\.?))?/giu)] : [];
  const sharedScale=numbers.length===2 && !numbers[0][2] && numbers[1][2];
  const amounts=numbers.map(([,value,scale],i)=>{
    const raw=Number(value.replace(/[ \u00a0\u202f]/g,"").replace(",","."));
    return raw*(scale || sharedScale && i===0 && raw<1000 ? 1000 : 1);
  });
  const [first,second]=amounts;
  const salaryMin=amounts.length<=2 && !/^до\s/iu.test(wage||"") ? first : null;
  const salaryMax=amounts.length<=2 ? second ?? (!/^от\s/iu.test(wage||"") ? first : null) : null;
  return vacancyFields({
    title, company, location, workFormat,direction,seniority,
    experienceText:field("опыт(?: работы)?|experience",160),
    originalUrl:permalink,publishedAt:date,status,
    salaryMin:salaryMin != null && salaryMin <= 10**12 && (salaryMax==null || salaryMin<=salaryMax) ? salaryMin : null,
    salaryMax:salaryMax != null && salaryMax <= 10**12 ? salaryMax : null,currency:amounts.length && amounts.length<=2 ? currency : null,
  });
}
