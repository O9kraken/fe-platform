import { lookup } from "node:dns/promises";
import { request } from "node:https";
import { BlockList, isIP } from "node:net";
import { HttpError, httpsUrl } from "../http.js";
import { himalayasAdapter } from "./himalayas.js";

const hosts = new Set((process.env.JOB_FEED_HOSTS || "").toLowerCase().split(",").map(host => host.trim()).filter(Boolean));
const categories = [
  ["tests", /тест|quiz/i], ["interviews", /собес|interview/i],
  ["vacancies", /работ|jobs?|ваканс|hiring/i], ["practice", /задач|practice/i],
  ["news", /новост|news/i], ["education", /курс|ноты|notes|учеб/i],
];

export const suggestCategory = name => categories.find(([, match]) => match.test(name))?.[0] || "mixed";

export function telegramIdentity(input) {
  let value = input.trim();
  if (value.startsWith("@")) value = value.slice(1);
  else if (!/^-\d+$/.test(value)) {
    const url = httpsUrl(value);
    if (!url || url.hostname !== "t.me" || url.search || url.hash) {
      throw new HttpError(400, "Введите @username, ссылку https://t.me/username или отрицательный ID чата.");
    }
    value = url.pathname.replace(/^\//, "").replace(/\/$/, "");
    if (/^-\d+$/.test(value)) throw new HttpError(400, "Укажите числовой ID отдельно.");
  }
  if (/^-[1-9]\d{0,15}$/.test(value) && Number.isSafeInteger(Number(value))) {
    return { key: value, chatId: value, link: null };
  }
  if (!/^[a-z][a-z0-9_]{3,30}[a-z0-9]$/i.test(value)) throw new HttpError(400, "Неверное имя Telegram.");
  return { key: value.toLowerCase(), chatId: null, link: `https://t.me/${value}` };
}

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

async function getJson(url) {
  // Pass the vetted address to TLS while keeping the original hostname for verification.
  const addresses = await lookup(url.hostname, { all: true, family: 4 });
  if (!addresses.length || addresses.some(({ address }) => nonPublic.check(address))) throw new Error("feed_address");
  return new Promise((resolve, reject) => {
    const signal = AbortSignal.timeout(8_000);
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
        if (size > 512_000) req.destroy(new Error("feed_too_large"));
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

async function bot(method, params) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token || !/^\d+:[A-Za-z0-9_-]+$/.test(token)) throw new HttpError(503, "Токен Telegram ещё не настроен.");
  let response;
  try {
    response = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(8_000),
      headers: { "Content-Type": "application/json" }, body: JSON.stringify(params),
    });
    if (response.ok) return (await response.json()).result;
  } catch {
    throw new HttpError(503, "Telegram временно не отвечает.");
  }
  throw new HttpError(response.status === 429 ? 503 : 409, "Чат недоступен. Проверьте ID и участие бота.");
}

export const adapters = {
  himalayas: himalayasAdapter(getJson),
  telegram: {
    identity: telegramIdentity,
    async verify(source) {
      if (["bot", "group"].includes(source.kind)) {
        throw new HttpError(409, "Для чужого бота или общего чата подключите отдельную партнёрскую ленту.");
      }
      const chatId = source.telegram_chat_id || `@${source.canonical_key}`;
      const [chat, me] = await Promise.all([bot("getChat", { chat_id: chatId }), bot("getMe", {})]);
      if (chat.type !== "channel") throw new HttpError(409, "Автоимпорт Telegram поддерживает каналы. Для других типов используйте согласованную ленту.");
      const member = await bot("getChatMember", { chat_id: chat.id, user_id: me.id });
      if (!["administrator", "creator", "member"].includes(member.status)) {
        throw new HttpError(409, "Добавьте бота проекта в канал и повторите проверку.");
      }
      return { kind: "channel", chatId: String(chat.id), name: chat.title };
    },
  },
  partner_feed: {
    identity(input) {
      const url = partnerUrl(input);
      return { key: url.href, chatId: null, link: url.href };
    },
    async verify(source) {
      const result = await getFeed(source.link);
      if (!Array.isArray(result?.items)) throw new HttpError(409, "Нужна лента JSON с массивом items.");
      return { kind: "feed", chatId: null, name: source.name };
    },
    pull(source) { return getFeed(source.link, source.cursor); },
  },
};
