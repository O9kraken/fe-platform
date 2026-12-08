import { httpsUrl } from "../http.js";
import { statedSalary, webDirection } from "./public-feed.js";

const origin = "https://himalayas.app";
const endpoint = `${origin}/jobs/api/search`;
const terms = ["frontend", "backend", "full stack"];
const levels = new Map([["Entry-level","junior"], ["Mid-level","middle"], ["Senior","senior"]]);
const salaryPeriods = new Set(["hourly", "weekly", "fortnightly", "monthly", "annual"]);

export function normalizeHimalayas(results, now) {
  const items = new Map();
  const revision = now.getTime();
  for (const result of results) {
    if (!Array.isArray(result?.jobs) || result.jobs.length > 20) throw new Error("himalayas_response");
    for (const job of result.jobs) {
      const title = typeof job?.title === "string" && job.title.trim().slice(0,240);
      const guid = typeof job?.guid === "string" && httpsUrl(job.guid);
      const applyUrl = typeof job?.applicationLink === "string" && httpsUrl(job.applicationLink);
      const position = title && webDirection(title, job.categories);
      if (!title || !position || !guid || guid.origin !== origin || !/^\/companies\/[^/]+\/jobs\/[^/]+$/.test(guid.pathname) ||
          guid.href.length > 200 || !applyUrl || job.applicationLink.length > 1200 ||
          !Number.isSafeInteger(job.expiryDate) || job.expiryDate * 1000 <= revision || job.expiryDate > 253402300799) continue;

      const countries = Array.isArray(job.locationRestrictions) ? job.locationRestrictions.filter(x=>typeof x === "string").join(", ") : "";
      const excerpt = typeof job.excerpt === "string" ? job.excerpt.trim().slice(0,2500) : "";
      const vacancy = {
        title, company:typeof job.companyName === "string" ? job.companyName.slice(0,160) : null,
        direction:position, market:"international", seniority:Array.isArray(job.seniority) && job.seniority.length === 1 ? levels.get(job.seniority[0]) ?? null : null,
        location:countries.length <= 160 ? countries || null : null,
        description:[excerpt, countries.length > 160 ? `Допустимые страны: ${countries}` : ""].filter(Boolean).join("\n\n").slice(0,8000),
        ...statedSalary(job.minSalary,job.maxSalary,job.currency,salaryPeriods.has(job.salaryPeriod) ? job.salaryPeriod : null),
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
    snapshot:true,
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
