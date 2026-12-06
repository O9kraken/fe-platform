import "../database.js";
import { ingestTelegramUpdate, validWebhookSecret } from "../../server/sources/telegram.js";

export default {
  async fetch(request) {
    if (request.method !== "POST") return new Response(null, { status: 405 });
    if (!validWebhookSecret(request.headers.get("x-telegram-bot-api-secret-token"), process.env.TELEGRAM_WEBHOOK_SECRET)) {
      return new Response(null, { status: 401 });
    }
    if (!request.body) return new Response(null, { status: 400 });
    const reader = request.body.getReader();
    const decoder = new TextDecoder();
    let size = 0, raw = "";
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 64_000) {
        await reader.cancel();
        return new Response(null, { status: 413 });
      }
      raw += decoder.decode(value, { stream: true });
    }
    let update;
    try { update = JSON.parse(raw + decoder.decode()); }
    catch { return new Response(null, { status: 400 }); }
    await ingestTelegramUpdate(update);
    return Response.json({ ok: true });
  },
};
