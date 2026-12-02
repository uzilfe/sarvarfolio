import * as db from "./db";
import { Telegram } from "./telegram";
import { T } from "./texts";
import type { Env, InlineKeyboard, TgCallbackQuery, TgMessage } from "./types";
import { channelChatId, channelUrl, normalizePhone, parseInstagramUsername, parseSource } from "./utils";

const REMOVE_KEYBOARD = { remove_keyboard: true };

function welcomeKeyboard(env: Env): InlineKeyboard {
  return {
    inline_keyboard: [
      [{ text: `📸 Instagram: @${env.INSTAGRAM_1}`, url: `https://instagram.com/${env.INSTAGRAM_1}` }],
      [{ text: `📸 Instagram: @${env.INSTAGRAM_2}`, url: `https://instagram.com/${env.INSTAGRAM_2}` }],
      [{ text: "📢 Telegram kanal", url: channelUrl(env.CHANNEL, env.CHANNEL_URL) }],
      [{ text: T.subscribeButton, callback_data: "sub" }],
    ],
  };
}

async function sendWelcome(env: Env, tg: Telegram, chatId: number) {
  await tg.sendMessage(chatId, T.welcome(env.INSTAGRAM_1, env.INSTAGRAM_2), welcomeKeyboard(env));
}

export async function handleStart(env: Env, tg: Telegram, msg: TgMessage, payload: string | undefined) {
  const user = msg.from!;
  const existing = await db.getParticipantByTg(env.DB, user.id);
  if (existing) {
    await tg.sendMessage(msg.chat.id, T.alreadyRegistered(existing.id, existing.ig_username), REMOVE_KEYBOARD);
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
  await sendWelcome(env, tg, msg.chat.id);
}

export async function handleUserMessage(env: Env, tg: Telegram, msg: TgMessage) {
  const user = msg.from!;
  const chatId = msg.chat.id;
  const state = await db.getState(env.DB, user.id);

  if (!state) {
    const existing = await db.getParticipantByTg(env.DB, user.id);
    if (existing) {
      await tg.sendMessage(chatId, T.alreadyRegistered(existing.id, existing.ig_username));
    } else {
      await tg.sendMessage(chatId, T.pressStart);
    }
    return;
  }

  switch (state.state) {
    case "subscribe":
      await sendWelcome(env, tg, chatId);
      return;

    case "name": {
      const name = (msg.text ?? "").replace(/\s+/g, " ").trim();
      if (name.length < 2 || name.length > 64 || name.startsWith("/")) {
        await tg.sendMessage(chatId, T.badName);
        return;
      }
      await db.setState(env.DB, user.id, { state: "phone", data: { ...state.data, name } });
      await tg.sendMessage(chatId, T.askPhone, {
        keyboard: [[{ text: T.phoneButton, request_contact: true }]],
        resize_keyboard: true,
        one_time_keyboard: true,
      });
      return;
    }

    case "phone": {
      // Faqat o'z raqamini tugma orqali yuborishi mumkin (birovning kontaktini emas).
      if (!msg.contact || msg.contact.user_id !== user.id) {
        await tg.sendMessage(chatId, T.badPhone);
        return;
      }
      const phone = normalizePhone(msg.contact.phone_number);
      if (await db.isPhoneTaken(env.DB, phone, user.id)) {
        await tg.sendMessage(chatId, T.phoneTaken, REMOVE_KEYBOARD);
        return;
      }
      await db.setState(env.DB, user.id, { state: "instagram", data: { ...state.data, phone } });
      await tg.sendMessage(chatId, T.askInstagram, REMOVE_KEYBOARD);
      return;
    }

    case "instagram": {
      const ig = parseInstagramUsername(msg.text);
      if (!ig) {
        await tg.sendMessage(chatId, T.badInstagram);
        return;
      }
      if (await db.isInstagramTaken(env.DB, ig, user.id)) {
        await tg.sendMessage(chatId, T.instagramTaken);
        return;
      }
      await db.setState(env.DB, user.id, { state: "confirm", data: { ...state.data, ig } });
      await tg.sendMessage(chatId, T.confirm(state.data.name!, state.data.phone!, ig), {
        inline_keyboard: [
          [{ text: T.confirmYes, callback_data: "reg_yes" }],
          [{ text: T.confirmEdit, callback_data: "reg_edit" }],
        ],
      });
      return;
    }

    case "confirm":
      await tg.sendMessage(chatId, T.confirm(state.data.name!, state.data.phone!, state.data.ig!), {
        inline_keyboard: [
          [{ text: T.confirmYes, callback_data: "reg_yes" }],
          [{ text: T.confirmEdit, callback_data: "reg_edit" }],
        ],
      });
      return;
  }
}

export async function handleUserCallback(env: Env, tg: Telegram, cq: TgCallbackQuery) {
  const user = cq.from;
  const chatId = cq.message?.chat.id ?? user.id;
  const state = await db.getState(env.DB, user.id);

  if (cq.data === "sub") {
    if (!state || state.state !== "subscribe") {
      await tg.answerCallback(cq.id);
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
    await tg.answerCallback(cq.id, T.subscribedOk);
    await db.setState(env.DB, user.id, { state: "name", data: state.data });
    await tg.sendMessage(chatId, T.askName);
    return;
  }

  if (cq.data === "reg_edit") {
    await tg.answerCallback(cq.id);
    if (!state || state.state !== "confirm") return;
    await db.setState(env.DB, user.id, { state: "name", data: { source: state.data.source } });
    if (cq.message) await tg.editMessageText(chatId, cq.message.message_id, "✏️ Qaytadan to'ldiramiz.");
    await tg.sendMessage(chatId, T.askName);
    return;
  }

  if (cq.data === "reg_yes") {
    if (!state || state.state !== "confirm") {
      await tg.answerCallback(cq.id);
      return;
    }
    if (!(await db.isRegistrationOpen(env.DB))) {
      await tg.answerCallback(cq.id);
      await db.clearState(env.DB, user.id);
      await tg.sendMessage(chatId, T.registrationClosed);
      return;
    }
    // Kanaldan chiqib ketmaganini oxirgi marta tekshiramiz.
    try {
      if (!(await tg.isChannelMember(channelChatId(env.CHANNEL), user.id))) {
        await tg.answerCallback(cq.id, T.notSubscribed, true);
        return;
      }
    } catch (e) {
      console.error("getChatMember xatosi:", e);
      await tg.answerCallback(cq.id, T.techError, true);
      return;
    }

    const { name, phone, ig, source } = state.data;
    const result = await db.insertParticipant(env.DB, {
      tgId: user.id,
      tgUsername: user.username,
      fullName: name!,
      phone: phone!,
      ig: ig!,
      source: source ?? "direct",
    });
    await tg.answerCallback(cq.id);

    if (!result.ok) {
      if (result.reason === "tg") {
        await db.clearState(env.DB, user.id);
        const existing = await db.getParticipantByTg(env.DB, user.id);
        if (existing) await tg.sendMessage(chatId, T.alreadyRegistered(existing.id, existing.ig_username));
      } else if (result.reason === "phone") {
        await db.setState(env.DB, user.id, { state: "phone", data: state.data });
        await tg.sendMessage(chatId, T.phoneTaken);
      } else {
        await db.setState(env.DB, user.id, { state: "instagram", data: state.data });
        await tg.sendMessage(chatId, `${T.instagramTaken}\n\n${T.askInstagram}`);
      }
      return;
    }

    await db.clearState(env.DB, user.id);
    if (cq.message) await tg.editMessageText(chatId, cq.message.message_id, T.confirm(name!, phone!, ig!) + "\n\n✅");
    await tg.sendMessage(chatId, T.registered(result.id));
    return;
  }

  await tg.answerCallback(cq.id);
}
