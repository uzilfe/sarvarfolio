import { handleAdminCallback, showPanel } from "./admin";
import { ensureSchema } from "./db";
import { Telegram } from "./telegram";
import { T } from "./texts";
import type { Env, TgUpdate } from "./types";
import { channelChatId, escapeHtml, parseAdminIds } from "./utils";
import { handleStart, handleUserCallback, handleUserMessage } from "./user";

async function handleUpdate(env: Env, update: TgUpdate): Promise<void> {
  const tg = new Telegram(env);
  const admins = parseAdminIds(env.ADMIN_IDS);

  if (update.message) {
    const msg = update.message;
    if (msg.chat.type !== "private" || !msg.from || msg.from.is_bot) return;
    const text = msg.text?.trim() ?? "";

    try {
      if (text === "/admin" && admins.has(msg.from.id)) {
        await showPanel(env, tg, msg.chat.id);
      } else if (text === "/start" || text.startsWith("/start ")) {
        await handleStart(env, tg, msg, text.split(" ")[1]);
      } else {
        await handleUserMessage(env, tg, msg);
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
      if (cq.data?.startsWith("a:")) {
        if (!admins.has(cq.from.id)) {
          await tg.answerCallback(cq.id, "Ruxsat yo'q", true);
          return;
        }
        await handleAdminCallback(env, tg, cq);
      } else {
        await handleUserCallback(env, tg, cq);
      }
    } catch (e) {
      console.error("callback handler:", e);
      await tg.answerCallback(cq.id, T.techError, true).catch(() => {});
    }
  }
}

/** Bir marta brauzerda ochiladi: webhook'ni o'rnatadi va sozlamalarni tekshiradi. */
async function setup(env: Env, origin: string): Promise<Response> {
  const tg = new Telegram(env);
  const lines: string[] = [];
  const ok = (s: string) => lines.push(`✅ ${s}`);
  const fail = (s: string) => lines.push(`❌ ${s}`);

  try {
    const me = await tg.call<{ id: number; username: string }>("getMe");
    ok(`Bot topildi: @${me.username}`);

    await tg.call("setWebhook", {
      url: `${origin}/webhook`,
      secret_token: env.WEBHOOK_SECRET,
      allowed_updates: ["message", "callback_query"],
      drop_pending_updates: false,
    });
    ok(`Webhook o'rnatildi: ${origin}/webhook`);

    await tg.call("setMyCommands", { commands: [{ command: "start", description: "Tanlovda qatnashish" }] });
    ok("Bot buyruqlari o'rnatildi");

    try {
      const member = await tg.call<{ status: string }>("getChatMember", {
        chat_id: channelChatId(env.CHANNEL),
        user_id: me.id,
      });
      if (member.status === "administrator") ok(`Bot ${env.CHANNEL} kanalida admin`);
      else fail(`Bot ${env.CHANNEL} kanalida admin emas (holati: ${member.status}). Botni kanalga admin qiling!`);
    } catch (e) {
      fail(`Kanalni tekshirib bo'lmadi (${String(e)}). Botni ${env.CHANNEL} kanaliga admin qiling!`);
    }

    const admins = parseAdminIds(env.ADMIN_IDS);
    if (admins.size) ok(`Adminlar: ${[...admins].join(", ")}`);
    else fail("ADMIN_IDS berilmagan");

    if (env.INSTAGRAM_1 && env.INSTAGRAM_2) ok(`Instagram: @${env.INSTAGRAM_1}, @${env.INSTAGRAM_2}`);
    else fail("INSTAGRAM_1 / INSTAGRAM_2 berilmagan");
  } catch (e) {
    fail(`Xatolik: ${String(e)} (BOT_TOKEN to'g'rimi?)`);
  }

  const html = `<!doctype html><meta charset="utf-8"><title>Bot sozlash</title>
<body style="font:16px/1.6 system-ui;max-width:720px;margin:40px auto;padding:0 16px">
<h2>Bot sozlamalari tekshiruvi</h2><pre style="white-space:pre-wrap">${escapeHtml(lines.join("\n"))}</pre></body>`;
  return new Response(html, { headers: { "content-type": "text/html; charset=utf-8" } });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (request.method === "POST" && url.pathname === "/webhook") {
      if (request.headers.get("X-Telegram-Bot-Api-Secret-Token") !== env.WEBHOOK_SECRET) {
        return new Response("forbidden", { status: 403 });
      }
      const update = (await request.json()) as TgUpdate;
      await ensureSchema(env.DB);
      await handleUpdate(env, update);
      // Har doim 200 qaytaramiz, aks holda Telegram shu xabarni qayta-qayta yuboradi.
      return new Response("ok");
    }

    if (url.pathname === "/setup") {
      if (!env.WEBHOOK_SECRET || url.searchParams.get("key") !== env.WEBHOOK_SECRET) {
        return new Response("forbidden", { status: 403 });
      }
      await ensureSchema(env.DB);
      return setup(env, url.origin);
    }

    return new Response("Bot ishlayapti ✅", { headers: { "content-type": "text/plain; charset=utf-8" } });
  },
} satisfies ExportedHandler<Env>;
