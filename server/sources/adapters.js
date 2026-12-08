import { lookup } from "node:dns/promises";
import { request } from "node:https";
import { BlockList, isIP } from "node:net";
import { HttpError, httpsUrl } from "../http.js";
import { himalayasAdapter } from "./himalayas.js";
import { jobicyAdapter } from "./jobicy.js";
import { remoteOkAdapter } from "./remoteok.js";
import { trudvsemAdapter } from "./trudvsem.js";

const hosts = new Set((process.env.JOB_FEED_HOSTS || "").toLowerCase().split(",").map(host => host.trim()).filter(Boolean));
const categories = [
  ["tests", /тест|quiz/i], ["interviews", /собес|interview/i],
  ["vacancies", /работ|jobs?|ваканс|hiring/i], ["practice", /задач|practice/i],
  ["news", /новост|news/i], ["education", /курс|ноты|notes|учеб/i],
];

export const suggestCategory = name => categories.find(([, match]) => match.test(name))?.[0] || "mixed";

function partnerUrl(input) {
  const url = httpsUrl(input);
  if (!url || url.hash || isIP(url.hostname) || !hosts.has(url.hostname)) {
    throw new HttpError(400, "Для этой ленты нужен HTTPS-адрес разрешённого партнёра.");
  }
  return url;
}

const nonPublic = new BlockList();
for (const [address, bits] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16],
  ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.168.0.0", 16],
  ["198.18.0.0", 15], ["198.51.100.0", 24], ["203.0.113.0", 24], ["224.0.0.0", 3],
]) nonPublic.addSubnet(address, bits);

function getFeed(input, cursor) {
  const url = partnerUrl(input);
  if (cursor) url.searchParams.set("cursor", cursor);
  return getJson(url);
}

async function getJson(url, {maxBytes = 512_000, timeout = 8_000} = {}) {
  // Pass the vetted address to TLS while keeping the original hostname for verification.
  const addresses = await lookup(url.hostname, { all: true, family: 4 });
  if (!addresses.length || addresses.some(({ address }) => nonPublic.check(address))) throw new Error("feed_address");
  return new Promise((resolve, reject) => {
    const signal = AbortSignal.timeout(timeout);
    const req = request(url, {
      signal,
      agent: false,
      lookup: (_name, options, done) => {
        const entry = addresses[0];
        if (options.all) done(null, [entry]);
        else done(null, entry.address, entry.family);
      },
      headers: { Accept: "application/json" },
    }, response => {
      if (response.statusCode !== 200 || !/^application\/json\b/i.test(response.headers["content-type"] || "")) {
        response.resume();
        reject(new Error("feed_response"));
        return;
      }
      let size = 0;
      const chunks = [];
      response.on("data", chunk => {
        size += chunk.length;
        if (size > maxBytes) req.destroy(new Error("feed_too_large"));
        else chunks.push(chunk);
      });
      response.on("error", reject);
      response.on("end", () => {
        try { resolve(JSON.parse(Buffer.concat(chunks).toString("utf8"))); }
        catch { reject(new Error("feed_json")); }
      });
    });
    req.on("error", reject);
    req.end();
  });
}

export const adapters = {
  trudvsem: trudvsemAdapter(getJson),
  himalayas: himalayasAdapter(getJson),
  jobicy: jobicyAdapter(getJson),
  remoteok: remoteOkAdapter(getJson),
  partner_feed: {
    identity(input) {
      const url = partnerUrl(input);
      return { key: url.href, link: url.href };
    },
    async verify(source) {
      const result = await getFeed(source.link);
      if (!Array.isArray(result?.items)) throw new HttpError(409, "Нужна лента JSON с массивом items.");
      return { kind: "feed", name: source.name };
    },
    pull(source) { return getFeed(source.link, source.cursor); },
  },
};
