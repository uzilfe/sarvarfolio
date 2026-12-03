import { notifyAdminsWinnerInfo } from "./admin";
import * as db from "./db";
import { Telegram } from "./telegram";
import { PHONE_KEYBOARD, T } from "./texts";
import type { Env, InlineKeyboard, TgCallbackQuery, TgMessage } from "./types";
import { channelChatId, channelUrl, normalizePhone, parseInstagramUsername, parseSource } from "./utils";

const REMOVE_KEYBOARD = { remove_keyboard: true };

function welcomeKeyboard(env: Env): InlineKeyboard {
  return {
    inline_keyboard: [
      [{ text: `1️⃣ Instagram: @${env.INSTAGRAM_1}`, url: `https://instagram.com/${env.INSTAGRAM_1}` }],
      [{ text: `2️⃣ Instagram: @${env.INSTAGRAM_2}`, url: `https://instagram.com/${env.INSTAGRAM_2}` }],
      [{ text: "3️⃣ Telegram kanal", url: channelUrl(env.CHANNEL, env.CHANNEL_URL) }],
      [{ text: T.confirmButton, callback_data: "sub" }],
    ],
  };
}

export async function handleStart(env: Env, tg: Telegram, msg: TgMessage, payload: string | undefined) {
  const user = msg.from!;
  const existing = await db.getParticipantByTg(env.DB, user.id);
  if (existing) {
    await db.refreshTelegramInfo(env.DB, user);
    const state = await db.getState(env.DB, user.id);
    if (existing.status === "pending" && state?.state === "winner_phone") {
      await tg.sendMessage(msg.chat.id, T.winnerSelected(existing.id), PHONE_KEYBOARD);
    } else if (existing.status === "pending" && state?.state === "winner_ig") {
      await tg.sendMessage(msg.chat.id, T.askInstagram, REMOVE_KEYBOARD);
    } else {
      await tg.sendMessage(msg.chat.id, T.alreadyRegistered(existing.id), REMOVE_KEYBOARD);
    }
    return;
  }
  if (!(await db.isRegistrationOpen(env.DB))) {
    await tg.sendMessage(msg.chat.id, T.registrationClosed, REMOVE_KEYBOARD);
    return;
  }
  // Manba: yangi havoladan kelgan bo'lsa shuni, aks holda avval saqlanganini olamiz.
  const prev = await db.getState(env.DB, user.id);
  const source = payload ? parseSource(payload) : (prev?.data.source ?? "direct");
  await db.setState(env.DB, user.id, { state: "subscribe", data: { source } });
  await tg.sendMessage(msg.chat.id, T.welcome(env.INSTAGRAM_1, env.INSTAGRAM_2), welcomeKeyboard(env));
}

export async function handleUserMessage(env: Env, tg: Telegram, msg: TgMessage) {
  const user = msg.from!;
  const chatId = msg.chat.id;
  const [state, participant] = await Promise.all([
    db.getState(env.DB, user.id),
    db.getParticipantByTg(env.DB, user.id),
  ]);

  // G'olibdan telefon va Instagram so'ralayotgan bo'lsa.
  if (participant && (state?.state === "winner_phone" || state?.state === "winner_ig")) {
    if (participant.status !== "pending") {
      await db.clearState(env.DB, user.id);
      await tg.sendMessage(chatId, T.alreadyRegistered(participant.id), REMOVE_KEYBOARD);
      return;
    }

    if (state.state === "winner_phone") {
      // Faqat o'z raqamini tugma orqali yuborishi mumkin.
      if (!msg.contact || msg.contact.user_id !== user.id) {
        await tg.sendMessage(chatId, T.badPhone, PHONE_KEYBOARD);
        return;
      }
      const phone = normalizePhone(msg.contact.phone_number);
      await db.setWinnerPhone(env.DB, participant.id, phone);
      await db.setState(env.DB, user.id, { state: "winner_ig", data: {} });
      await tg.sendMessage(chatId, T.askInstagram, REMOVE_KEYBOARD);
      await notifyAdminsWinnerInfo(env, tg, { ...participant, winner_phone: phone });
      return;
    }

    const ig = parseInstagramUsername(msg.text);
    if (!ig) {
      await tg.sendMessage(chatId, T.badInstagram);
      return;
    }
    await db.setWinnerInstagram(env.DB, participant.id, ig);
    await db.clearState(env.DB, user.id);
    await tg.sendMessage(chatId, T.winnerInfoReceived);
    await notifyAdminsWinnerInfo(env, tg, { ...participant, winner_ig: ig });
    return;
  }

  if (participant) {
    await db.refreshTelegramInfo(env.DB, user);
    await tg.sendMessage(chatId, T.alreadyRegistered(participant.id), REMOVE_KEYBOARD);
    return;
  }
  if (state?.state === "subscribe") {
    await tg.sendMessage(chatId, T.welcome(env.INSTAGRAM_1, env.INSTAGRAM_2), welcomeKeyboard(env));
    return;
  }
  await tg.sendMessage(chatId, T.pressStart);
}

export async function handleUserCallback(env: Env, tg: Telegram, cq: TgCallbackQuery) {
  if (cq.data !== "sub") {
    await tg.answerCallback(cq.id);
    return;
  }

  const user = cq.from;
  const chatId = cq.message?.chat.id ?? user.id;

  const existing = await db.getParticipantByTg(env.DB, user.id);
  if (existing) {
    await tg.answerCallback(cq.id);
    await tg.sendMessage(chatId, T.alreadyRegistered(existing.id));
    return;
  }
  if (!(await db.isRegistrationOpen(env.DB))) {
    await tg.answerCallback(cq.id);
    await tg.sendMessage(chatId, T.registrationClosed);
    return;
  }

  let member: boolean;
  try {
    member = await tg.isChannelMember(channelChatId(env.CHANNEL), user.id);
  } catch (e) {
    console.error("getChatMember xatosi (bot kanalda adminmi?):", e);
    await tg.answerCallback(cq.id, T.techError, true);
    return;
  }
  if (!member) {
    await tg.answerCallback(cq.id, T.notSubscribed, true);
    return;
  }

  const state = await db.getState(env.DB, user.id);
  const participant = await db.registerParticipant(env.DB, {
    tgId: user.id,
    tgUsername: user.username,
    firstName: user.first_name,
    lastName: user.last_name,
    source: state?.data.source ?? "direct",
  });
  await db.clearState(env.DB, user.id);
  await tg.answerCallback(cq.id, "✅");
  await tg.sendMessage(chatId, T.registered(participant.id));
}
