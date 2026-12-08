import { httpsUrl } from "../http.js";
import { feedDate, feedText, webDirection } from "./public-feed.js";

const origin = "https://remoteok.com";
const levels = new Map([["junior","junior"], ["mid-level","middle"], ["senior","senior"]]);

export function normalizeRemoteOk(data, now) {
  if (!Array.isArray(data) || typeof data[0]?.legal !== "string" || data.length > 101) throw new Error("remoteok_response");
  const items = [];
  for (const job of data.slice(1)) {
    const title = feedText(job?.position,240);
    const direction = title && webDirection(title,job.tags);
    const url = httpsUrl(job?.url);
    const publishedAt = feedDate(job?.date);
    const id = String(job?.id);
    if (!/^\d{1,15}$/.test(id) || !direction || !publishedAt || !url || url.origin !== origin ||
        !url.pathname.startsWith("/remote-jobs/")) continue;
    const seniority = Array.isArray(job.tags) ? [...new Set(job.tags.map(tag=>levels.get(tag)).filter(Boolean))] : [];
    items.push({id,revision:now.getTime(),vacancy:{
      title,direction,market:"international",company:feedText(job.company,160),location:feedText(job.location,160),workFormat:"remote",
      seniority:seniority.length === 1 ? seniority[0] : null,
      originalUrl:url.href,applyUrl:url.href,publishedAt,status:"active",
    }});
  }
  return {items};
}

export function remoteOkAdapter(getJson) {
  const pull = async () => normalizeRemoteOk(await getJson(new URL(`${origin}/api?tag=dev`),{maxBytes:2_000_000}),new Date());
  return {
    snapshot:true,
    async verify() {
      await pull();
      return {kind:"feed",chatId:null,name:"Remote OK"};
    },
    pull,
  };
}
