import { httpsUrl } from "../http.js";
import { feedDate, feedText, statedSalary, webDirection } from "./public-feed.js";

const endpoint = "https://opendata.trudvsem.ru/api/v1/vacancies";
const positionQueries = ["frontend","фронтенд","backend","бэкенд","fullstack","фулстек"];
const windowMs = 30 * 24 * 60 * 60 * 1000;
const vacancyId = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

export function normalizeTrudvsem(responses, now) {
  const items = new Map();
  for (const data of responses) {
    if (Number(data?.status) !== 200 || !Array.isArray(data.results?.vacancies) || data.results.vacancies.length > 15) {
      throw new Error("trudvsem_response");
    }
    for (const entry of data.results.vacancies) {
      const job = entry?.vacancy;
      if (!job || !vacancyId.test(job.id) || job.source !== "Вакансия работодателя") continue;
      const title = feedText(job["job-name"],240);
      if (!title || /аналитик|тестировщик|\b(?:qa|analyst|tester)\b/iu.test(title)) continue;
      const workText = /разработчик|программист|\b(?:engineer|developer)\b/iu.test(title) ? [job.duty,job.requirements] : [];
      const direction = webDirection(title,workText.filter(value=>typeof value === "string"));
      const url = httpsUrl(job.vac_url);
      const publishedAt = feedDate(job["creation-date"]);
      const refreshed = Date.parse(job.date_modify ?? job["creation-date"]);
      if (!direction || !publishedAt || !Number.isFinite(refreshed) || refreshed + windowMs <= now.getTime() ||
          !url || url.origin !== "https://trudvsem.ru" || !url.pathname.startsWith("/vacancy/card/")) continue;

      const experience = job.requirement?.experience;
      const currency = /руб|₽|\bRUB\b/i.test(job.currency || "") ? "RUB" : job.currency;
      const salaryMin = Number(job.salary_min) > 0 ? Number(job.salary_min) : null;
      const salaryMax = Number(job.salary_max) > 0 ? Number(job.salary_max) : null;
      const workFormat = /дистанц|удал[её]н/i.test(job.schedule || "") ? "remote" : null;
      items.set(job.id,{id:job.id,revision:now.getTime(),vacancy:{
        title,direction,market:"ru",company:feedText(job.company?.name,160),location:feedText(job.region?.name,160),
        description:job.workPlaceType?.workPlaceQuota === true ? "Квотируемая вакансия. Условия указаны в первоисточнике." : null,
        experienceMonths:Number.isInteger(experience) && experience >= 0 && experience <= 60 ? experience * 12 : null,
        originalUrl:url.href,applyUrl:url.href,publishedAt,expiresAt:new Date(refreshed + windowMs).toISOString(),workFormat,
        ...statedSalary(salaryMin,salaryMax,currency,null),status:"active",
      }});
    }
  }
  return {items:[...items.values()]};
}

export function trudvsemAdapter(getJson) {
  const search = (text, now) => {
    const url = new URL(endpoint);
    const modifiedFrom = new Date(now.getTime() - windowMs).toISOString().replace(/\.\d{3}Z$/,"Z");
    url.search = new URLSearchParams({limit:15,text,modifiedFrom});
    return getJson(url,{maxBytes:1_000_000,timeout:38_000});
  };
  return {
    snapshot:true,
    async verify() {
      const now = new Date();
      normalizeTrudvsem([await search(positionQueries[0],now)],now);
      return {kind:"feed",name:"Работа России"};
    },
    async pull() {
      const now = new Date();
      const results = await Promise.all(positionQueries.map(text=>search(text,now)));
      return normalizeTrudvsem(results,now);
    },
  };
}
