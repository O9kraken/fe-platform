import { HttpError, httpsUrl } from "../http.js";

const origin = "https://himalayas.app";
const endpoint = `${origin}/jobs/api/search`;
const terms = ["frontend", "backend", "full stack"];
const levels = new Map([["Entry-level","junior"], ["Mid-level","middle"], ["Senior","senior"]]);
const directionPatterns = [
  ["fullstack", /\bfull[\s-]*stack\b/i],
  ["frontend", /\bfront[\s-]*end\b/i],
  ["backend", /\bback[\s-]*end\b/i],
];

function direction(title, categories) {
  const matches = text => directionPatterns.filter(([, pattern]) => pattern.test(text)).map(([key]) => key);
  const byTitle = matches(title);
  if (byTitle.length) return byTitle[0];
  const byCategory = matches(Array.isArray(categories) ? categories.join(" ") : "");
  return byCategory.length === 1 ? byCategory[0] : null;
}

export function normalizeHimalayas(results, now) {
  const items = new Map();
  const revision = now.getTime();
  for (const result of results) {
    if (!Array.isArray(result?.jobs) || result.jobs.length > 20) throw new Error("himalayas_response");
    for (const job of result.jobs) {
      const title = typeof job?.title === "string" && job.title.trim().slice(0,240);
      const guid = typeof job?.guid === "string" && httpsUrl(job.guid);
      const applyUrl = typeof job?.applicationLink === "string" && httpsUrl(job.applicationLink);
      const position = title && direction(title, job.categories);
      if (!title || !position || !guid || guid.origin !== origin || !/^\/companies\/[^/]+\/jobs\/[^/]+$/.test(guid.pathname) ||
          guid.href.length > 200 || !applyUrl || job.applicationLink.length > 1200 ||
          !Number.isSafeInteger(job.expiryDate) || job.expiryDate * 1000 <= revision || job.expiryDate > 253402300799) continue;

      const countries = Array.isArray(job.locationRestrictions) ? job.locationRestrictions.filter(x=>typeof x === "string").join(", ") : "";
      const excerpt = typeof job.excerpt === "string" ? job.excerpt.trim().slice(0,2500) : "";
      const salaryMin = job.salaryPeriod === "monthly" && Number.isFinite(job.minSalary) ? job.minSalary : null;
      const salaryMax = job.salaryPeriod === "monthly" && Number.isFinite(job.maxSalary) ? job.maxSalary : null;
      const validSalary = /^[A-Z]{3}$/.test(job.currency || "") && [salaryMin,salaryMax].every(value=>value === null || value >= 0 && value <= 10 ** 12) &&
        (salaryMin === null || salaryMax === null || salaryMin <= salaryMax);
      const vacancy = {
        title, company:typeof job.companyName === "string" ? job.companyName.slice(0,160) : null,
        direction:position, seniority:Array.isArray(job.seniority) && job.seniority.length === 1 ? levels.get(job.seniority[0]) ?? null : null,
        location:countries.length <= 160 ? countries || null : null,
        description:[excerpt, countries.length > 160 ? `Допустимые страны: ${countries}` : ""].filter(Boolean).join("\n\n").slice(0,8000),
        salaryMin:validSalary ? salaryMin : null, salaryMax:validSalary ? salaryMax : null,
        currency:validSalary && (salaryMin !== null || salaryMax !== null) ? job.currency : null,
        workFormat:"remote", originalUrl:guid.href, applyUrl:job.applicationLink,
        expiresAt:new Date(job.expiryDate * 1000).toISOString(), status:"active",
      };
      items.set(guid.href,{id:guid.href,revision,vacancy});
    }
  }
  return {items:[...items.values()]};
}

export function himalayasAdapter(getJson) {
  const search = term => {
    const url = new URL(endpoint);
    url.search = new URLSearchParams({q:term,sort:"recent",ai_training:"hide"});
    return getJson(url);
  };
  return {
    async verify() {
      normalizeHimalayas([await search(terms[0])], new Date());
      return {kind:"feed",chatId:null,name:"Himalayas"};
    },
    async pull() {
      const results = await Promise.all(terms.map(search));
      return normalizeHimalayas(results,new Date());
    },
  };
}
