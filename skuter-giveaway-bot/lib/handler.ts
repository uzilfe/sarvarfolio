import { handleAdminCallback, isAdminId, showPanel } from "./admin";
import type { Store } from "./store";
import { Telegram } from "./telegram";
import { T } from "./texts";
import type { Config, TgUpdate } from "./types";
import { channelChatId, escapeHtml } from "./utils";
import { handleStart, handleUserCallback, handleUserMessage } from "./user";

export interface Ctx {
  cfg: Config;
  tg: Telegram;
  store: Store;
}

export function makeCtx(cfg: Config, store: Store): Ctx {
  return { cfg, store, tg: new Telegram(cfg) };
}

export async function handleUpdate(ctx: Ctx, update: TgUpdate): Promise<void> {
  const { tg } = ctx;

  if (update.message) {
    const msg = update.message;
    if (msg.chat.type !== "private" || !msg.from || msg.from.is_bot) return;
    const text = msg.text?.trim() ?? "";
    try {
      if (text === "/admin") {
        if (await isAdminId(ctx, msg.from.id)) await showPanel(ctx, msg.chat.id);
        else await tg.sendMessage(msg.chat.id, T.pressStart);
      } else if (text === "/start" || text.startsWith("/start ")) {
        await handleStart(ctx, msg, text.split(" ")[1]);
      } else {
        await handleUserMessage(ctx, msg);
      }
    } catch (e) {
      console.error("message handler:", e);
      await tg.sendMessage(msg.chat.id, T.techError).catch(() => {});
    }
    return;
  }

  if (update.callback_query) {
    const cq = update.callback_query;
    try {
      if (cq.data?.startsWith("a:")) await handleAdminCallback(ctx, cq);
      else await handleUserCallback(ctx, cq);
    } catch (e) {
      console.error("callback handler:", e);
      await tg.answerCallback(cq.id, T.techError, true).catch(() => {});
    }
  }
}

/** Webhook'ni o'rnatadi va sozlamalarni tekshiradi. Natijani matn ko'rinishida qaytaradi. */
export async function runSetup(ctx: Ctx, origin: string): Promise<{ ok: boolean; lines: string[]; bot?: string }> {
  const { tg, cfg } = ctx;
  const lines: string[] = [];
  let ok = true;
  const good = (s: string) => lines.push(`✅ ${s}`);
  const bad = (s: string) => {
    ok = false;
    lines.push(`❌ ${s}`);
  };
  let botUsername: string | undefined;

  try {
    const me = await tg.call<{ id: number; username: string }>("getMe");
    botUsername = me.username;
    good(`Bot topildi: @${me.username}`);

    await tg.call("setWebhook", {
      url: `${origin}/api/bot`,
      secret_token: cfg.webhookSecret,
      allowed_updates: ["message", "callback_query"],
      max_connections: 40,
    });
    good(`Webhook o'rnatildi: ${origin}/api/bot`);

    await tg.call("setMyCommands", { commands: [{ command: "start", description: "Tanlovda qatnashish" }] });
    good("Bot buyruqlari o'rnatildi");

    try {
      const member = await tg.call<{ status: string }>("getChatMember", { chat_id: channelChatId(cfg.channel), user_id: me.id });
      if (member.status === "administrator") good(`Bot ${cfg.channel} kanalida admin`);
      else bad(`Bot ${cfg.channel} kanalida admin emas (holati: ${member.status}). Botni kanalga admin qiling!`);
    } catch (e) {
      bad(`Kanalni tekshirib bo'lmadi (${String(e)}). Botni ${cfg.channel} kanaliga admin qiling!`);
    }

    const store = ctx.store;
    const admins = [...new Set([...cfg.adminIds, ...(await store.getAdmins())])];
    if (admins.length) good(`Adminlar: ${admins.join(", ")}`);
    else bad(`Hali admin yo'q. Admin bo'lish uchun oching: https://t.me/${me.username}?start=admin_${cfg.adminSecret}`);

    good(`Instagram: @${cfg.instagram1}, @${cfg.instagram2}`);
    good(`Ishtirokchilar soni: ${(await store.listParticipants()).length}`);
  } catch (e) {
    bad(`Xatolik: ${escapeHtml(String(e))}`);
  }
  return { ok, lines, bot: botUsername };
}
