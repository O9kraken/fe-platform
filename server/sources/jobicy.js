import { setTimeout as pause } from "node:timers/promises";
import { httpsUrl } from "../http.js";
import { feedDate, feedText, statedSalary, webDirection } from "./public-feed.js";

const origin = "https://jobicy.com";
const feed = `${origin}/api/jobs?count=25&tag=frontend,front-end,backend,back-end,fullstack,full-stack`;
const levels = new Map([["entry-level","junior"], ["junior","junior"], ["midweight","middle"], ["senior","senior"]]);
const periods = new Map([["hourly","hourly"], ["weekly","weekly"], ["monthly","monthly"], ["yearly","annual"]]);

export function normalizeJobicy(data, now) {
  if (data?.success !== true || !Array.isArray(data.jobs) || data.jobs.length > 25) throw new Error("jobicy_response");
  const items = [];
  for (const job of data.jobs) {
    const title = feedText(job?.jobTitle,240);
    const direction = title && webDirection(title,job.jobIndustry);
    const url = httpsUrl(job?.url);
    const publishedAt = feedDate(job?.pubDate);
    const expiresAt = feedDate(job?.expiryDate);
    if (!Number.isSafeInteger(job?.id) || job.id <= 0 || !direction || !publishedAt || !url || url.origin !== origin ||
        !url.pathname.startsWith("/jobs/") || expiresAt && Date.parse(expiresAt) <= now.getTime()) continue;
    items.push({id:String(job.id),revision:now.getTime(),vacancy:{
      title, direction, market:"international", company:feedText(job.companyName,160), location:feedText(job.jobGeo,160), workFormat:"remote",
      seniority:Array.isArray(job.jobLevelSlugs) && job.jobLevelSlugs.length === 1 ? levels.get(job.jobLevelSlugs[0]) ?? null : null,
      description:feedText(job.jobExcerpt,2500), originalUrl:url.href, applyUrl:url.href, publishedAt, expiresAt,
      ...statedSalary(job.salaryMin,job.salaryMax,job.salaryCurrency,periods.get(job.salaryPeriod) ?? null), status:"active",
    }});
  }
  return {items};
}

export function jobicyAdapter(getJson) {
  const pull = async () => normalizeJobicy(await getJson(new URL(feed)),new Date());
  return {
    snapshot:true,
    async verify() {
      await pull();
      return {kind:"feed",chatId:null,name:"Jobicy"};
    },
    pull,
    async checkMissing(ids) {
      if (!ids.length) return {active:[],closed:[]};
      const url = new URL(`${origin}/api/jobs/status`);
      url.searchParams.set("ids",ids.join(","));
      await pause(1100);
      const data = await getJson(url);
      if (data?.success !== true || !Array.isArray(data.jobs)) throw new Error("jobicy_status");
      const statuses = new Map(data.jobs.map(item=>[String(item.id),item.status]));
      if (!ids.every(id=>["active","closed","unknown"].includes(statuses.get(id)))) throw new Error("jobicy_status");
      return {active:ids.filter(id=>statuses.get(id) === "active"),closed:ids.filter(id=>statuses.get(id) === "closed")};
    },
  };
}
