import { notifyAdminsWinnerInfo } from "./admin";
import type { Ctx } from "./handler";
import { PHONE_KEYBOARD, T } from "./texts";
import type { InlineKeyboard, TgCallbackQuery, TgMessage } from "./types";
import { channelChatId, channelUrl, normalizePhone, parseInstagramUsername, parseSource } from "./utils";

const REMOVE_KEYBOARD = { remove_keyboard: true };

function welcomeKeyboard(ctx: Ctx, source: string): InlineKeyboard {
  const { cfg } = ctx;
  return {
    inline_keyboard: [
      [{ text: `1️⃣ Instagram: @${cfg.instagram1}`, url: `https://instagram.com/${cfg.instagram1}` }],
      [{ text: `2️⃣ Instagram: @${cfg.instagram2}`, url: `https://instagram.com/${cfg.instagram2}` }],
      [{ text: "3️⃣ Telegram kanal", url: channelUrl(cfg.channel, cfg.channelUrl) }],
      // Manba (stories/reels/bio) tugmaning o'zida saqlanadi — bazaga qo'shimcha yozuv kerak emas.
      [{ text: T.confirmButton, callback_data: `sub:${source}` }],
    ],
  };
}

export async function sendWelcome(ctx: Ctx, chatId: number, source = "direct") {
  await ctx.tg.sendMessage(chatId, T.welcome(ctx.cfg.instagram1, ctx.cfg.instagram2), welcomeKeyboard(ctx, source));
}

export async function handleStart(ctx: Ctx, msg: TgMessage, payload: string | undefined) {
  const user = msg.from!;

  // Admin bo'lish havolasi: t.me/<bot>?start=admin_<ADMIN_SECRET>
  if (payload?.startsWith("admin_")) {
    if (payload === `admin_${ctx.cfg.adminSecret}`) {
      await ctx.store.addAdmin(user.id);
      await ctx.tg.sendMessage(msg.chat.id, "✅ Siz bot admini bo'ldingiz. Admin panel: /admin");
    } else {
      await ctx.tg.sendMessage(msg.chat.id, "❌ Admin havolasi noto'g'ri.");
    }
    return;
  }

  await sendWelcome(ctx, msg.chat.id, parseSource(payload));
}

export async function handleUserMessage(ctx: Ctx, msg: TgMessage) {
  const { tg, store } = ctx;
  const user = msg.from!;
  const chatId = msg.chat.id;

  // Faqat hozir tekshirilayotgan g'olibdan telefon va Instagram kutiladi.
  const pending = await store.getPending();
  if (!pending || pending.tg_id !== user.id) {
    await tg.sendMessage(chatId, T.pressStart, REMOVE_KEYBOARD);
    return;
  }

  if (pending.step === "phone") {
    // Faqat o'z raqamini tugma orqali yuborishi mumkin.
    if (!msg.contact || msg.contact.user_id !== user.id) {
      await tg.sendMessage(chatId, T.badPhone, PHONE_KEYBOARD);
      return;
    }
    const next = { ...pending, phone: normalizePhone(msg.contact.phone_number), step: "ig" as const };
    await store.setPending(next);
    await tg.sendMessage(chatId, T.askInstagram, REMOVE_KEYBOARD);
    await notifyAdminsWinnerInfo(ctx, next);
    return;
  }

  if (pending.step === "ig") {
    const ig = parseInstagramUsername(msg.text);
    if (!ig) {
      await tg.sendMessage(chatId, T.badInstagram);
      return;
    }
    const next = { ...pending, ig, step: "done" as const };
    await store.setPending(next);
    await tg.sendMessage(chatId, T.winnerInfoReceived);
    await notifyAdminsWinnerInfo(ctx, next);
    return;
  }

  await tg.sendMessage(chatId, T.winnerInfoReceived);
}

export async function handleUserCallback(ctx: Ctx, cq: TgCallbackQuery) {
  const { tg, store, cfg } = ctx;
  if (!cq.data?.startsWith("sub")) {
    await tg.answerCallback(cq.id);
    return;
  }

  const user = cq.from;
  const chatId = cq.message?.chat.id ?? user.id;

  if (await store.isClosed()) {
    await tg.answerCallback(cq.id);
    const existing = await store.getParticipant(user.id);
    await tg.sendMessage(chatId, existing ? T.alreadyRegistered(user.id) : T.registrationClosed);
    return;
  }

  let member: boolean;
  try {
    member = await tg.isChannelMember(channelChatId(cfg.channel), user.id);
  } catch (e) {
    console.error("getChatMember xatosi (bot kanalda adminmi?):", e);
    await tg.answerCallback(cq.id, T.techError, true);
    return;
  }
  if (!member) {
    await tg.answerCallback(cq.id, T.notSubscribed, true);
    return;
  }

  const created = await store.addParticipant({
    tg_id: user.id,
    tg_username: user.username ?? null,
    first_name: user.first_name,
    last_name: user.last_name ?? null,
    source: parseSource(cq.data.split(":")[1]),
    created_at: new Date().toISOString(),
  });
  await tg.answerCallback(cq.id, "✅");
  await tg.sendMessage(chatId, created ? T.registered(user.id) : T.alreadyRegistered(user.id));
}

