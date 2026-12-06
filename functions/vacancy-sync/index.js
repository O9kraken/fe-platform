import "../database.js";
import { parseTriggerDelivery } from "@neon/functions/triggers";
import { scheduledSync } from "../../server/sources/sync.js";

export default {
  async fetch(request) {
    if (request.method !== "POST" || !request.headers.has("x-neon-trigger-invocation-id")) return new Response(null, { status: 401 });
    const delivery = await parseTriggerDelivery(request);
    if (!delivery.ok || delivery.invocation.type !== "schedule") return new Response(null, { status: 400 });
    const slot = new Date(delivery.invocation.data.scheduledAt);
    if (Number.isNaN(slot.getTime())) return new Response(null, { status: 400 });
    const results = await scheduledSync({ slot, retry: new URL(request.url).pathname === "/retry" });
    return Response.json({ results });
  },
};
