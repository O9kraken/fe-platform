import { timingSafeEqual } from "node:crypto";
import { transaction } from "../db.js";
import { upsertPublication } from "./sync.js";

export function validWebhookSecret(received, expected) {
  if (!expected || !received || received.length !== expected.length) return false;
  const left = Buffer.from(received);
  const right = Buffer.from(expected);
  return left.length === right.length && timingSafeEqual(left, right);
}

export async function ingestTelegramUpdate(update) {
  const message = update?.edited_channel_post || update?.channel_post;
  if (message?.chat?.type !== "channel" || !Number.isSafeInteger(message.chat.id)
    || !Number.isSafeInteger(message.message_id) || !Number.isSafeInteger(message.date)
    || !Number.isSafeInteger(update.update_id)) return false;
  const text = message.text || message.caption;
  if (typeof text !== "string" || !text.trim()) return false;
  const stamp = message.edit_date || message.date;
  if (!Number.isSafeInteger(stamp) || stamp < 0 || stamp > 4_000_000_000) return false;
  const revision = stamp * 1_000_000 + Math.abs(update.update_id % 1_000_000);
  return transaction(async client => {
    const { rows } = await client.query(`
      SELECT s.id,s.link FROM vacancy_sources s JOIN source_permissions p ON p.source_id=s.id
      WHERE s.telegram_chat_id=$1 AND s.kind='channel' AND s.enabled AND s.archived_at IS NULL
        AND s.verified_at IS NOT NULL AND p.can_collect AND p.can_store
        AND (p.expires_at IS NULL OR p.expires_at>now())
      FOR UPDATE OF s
    `, [String(message.chat.id)]);
    if (!rows.length) return false;
    const source = rows[0];
    const permalink = source.link && `${source.link}/${message.message_id}`;
    const item = await upsertPublication(client, source.id, String(message.message_id), revision, {
      text: text.slice(0, 10_000), date: new Date(message.date * 1000).toISOString(), permalink,
    });
    await client.query(`UPDATE source_sync_state SET publications_count=publications_count+$2,
      duplicates_count=duplicates_count+$3 WHERE source_id=$1`,
    [source.id, item?.created ? 1 : 0, item ? 0 : 1]);
    return Boolean(item);
  });
}
