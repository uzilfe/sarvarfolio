import type { Config } from "./types";
import { parseAdminIds } from "./utils";

function required(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} sozlanmagan`);
  return value;
}

export function loadConfig(): Config {
  return {
    botToken: required("BOT_TOKEN"),
    webhookSecret: required("WEBHOOK_SECRET"),
    adminSecret: required("ADMIN_SECRET"),
    adminIds: parseAdminIds(process.env.ADMIN_IDS),
    channel: required("CHANNEL"),
    channelUrl: process.env.CHANNEL_URL?.trim() || undefined,
    instagram1: required("INSTAGRAM_1").replace(/^@/, ""),
    instagram2: required("INSTAGRAM_2").replace(/^@/, ""),
    telegramApi: process.env.TELEGRAM_API?.trim() || undefined,
  };
}
