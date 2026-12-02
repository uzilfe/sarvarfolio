import * as db from "./db";
import { Telegram } from "./telegram";
import { T } from "./texts";
import type { Env, InlineKeyboard, Participant, TgCallbackQuery } from "./types";
import { channelChatId, escapeHtml, secureRandomIndex, toExcelTsv } from "./utils";

/** Bitta bosishda nechta ishtirokchini kanal obunasi bo'yicha tekshirish mumkin (Cloudflare limitlari uchun). */
const MAX_DRAW_ATTEMPTS = 20;

const STATUS_LABEL: Record<Participant["status"], string> = {
  active: "Faol",
  pending: "Tekshiruvda (g'olib)",
  winner: "G'olib",
  disqualified: "Chetlatilgan",
};

/** D1 vaqti (UTC) → Toshkent vaqti. */
function tashkentTime(utc: string): string {
  const d = new Date(utc.replace(" ", "T") + "Z");
  if (Number.isNaN(d.getTime())) return utc;
  return new Date(d.getTime() + 5 * 3600_000).toISOString().replace("T", " ").slice(0, 16);
}

async function panelText(env: Env): Promise<string> {
  const s = await db.stats(env.DB);
  const open = await db.isRegistrationOpen(env.DB);
  const sources = s.sources.length
    ? s.sources.map((r) => `   • ${escapeHtml(r.k)}: <b>${r.n}</b>`).join("\n")
    : "   —";
  return (
    `🛠 <b>Admin panel</b>\n\n` +
    `Ro'yxatdan o'tish: ${open ? "🟢 <b>ochiq</b>" : "🔴 <b>yopiq</b>"}\n\n` +
    `👥 Jami ishtirokchilar: <b>${s.total}</b>\n` +
    `📅 Bugun qo'shilgan: <b>${s.today}</b>\n` +
    `✅ Faol: <b>${s.status.active ?? 0}</b>\n` +
    `🚫 Chetlatilgan: <b>${s.status.disqualified ?? 0}</b>\n` +
    `🏆 G'olib: <b>${(s.status.winner ?? 0) + (s.status.pending ?? 0)}</b>\n\n` +
    `📍 Qayerdan kelgan:\n${sources}`
  );
}

async function panelKeyboard(env: Env): Promise<InlineKeyboard> {
  const open = await db.isRegistrationOpen(env.DB);
  return {
    inline_keyboard: [
      [{ text: "🔄 Yangilash", callback_data: "a:stats" }],
      [{ text: "📥 Excel'ga yuklab olish", callback_data: "a:export" }],
      [{ text: "🎲 G'olibni aniqlash", callback_data: "a:draw" }],
      [{ text: "🏆 G'oliblar ro'yxati", callback_data: "a:winners" }],
      [
        open
          ? { text: "🔴 Ro'yxatdan o'tishni yopish", callback_data: "a:toggle" }
          : { text: "🟢 Ro'yxatdan o'tishni ochish", callback_data: "a:toggle" },
      ],
    ],
  };
}

export async function showPanel(env: Env, tg: Telegram, chatId: number) {
  await tg.sendMessage(chatId, await panelText(env), await panelKeyboard(env));
}

function winnerCard(env: Env, p: Participant, eligible: number | null, skipped: number): string {
  const tgLink = p.tg_username
    ? `<a href="tg://user?id=${p.tg_id}">${escapeHtml(p.full_name)}</a> (@${escapeHtml(p.tg_username)})`
    : `<a href="tg://user?id=${p.tg_id}">${escapeHtml(p.full_name)}</a>`;
  let text =
    `🎲 <b>G'olib aniqlandi!</b> (tasdiqlash kutilmoqda)\n\n` +
    `🎟 Raqam: <b>№${p.id}</b>\n` +
    `👤 Ism: <b>${escapeHtml(p.full_name)}</b>\n` +
    `📱 Telefon: <b>${escapeHtml(p.phone)}</b>\n` +
    `📸 Instagram: <a href="https://instagram.com/${p.ig_username}">@${escapeHtml(p.ig_username)}</a>\n` +
    `💬 Telegram: ${tgLink}\n` +
    `📍 Manba: ${escapeHtml(p.source)}\n` +
    `🕒 Ro'yxatdan o'tgan: ${tashkentTime(p.created_at)}\n`;
  if (eligible !== null) text += `\n👥 Qur'ada qatnashgan faol ishtirokchilar: <b>${eligible}</b>\n`;
  if (skipped > 0) text += `🚫 Telegram kanaldan chiqib ketgani uchun chetlatildi: <b>${skipped}</b> ta\n`;
  text +=
    `\n✅ Telegram kanal obunasi tasdiqlandi.\n\n` +
    `👉 <b>Endi Instagram'ni qo'lda tekshiring:</b>\n` +
    `@${escapeHtml(env.INSTAGRAM_1)} va @${escapeHtml(env.INSTAGRAM_2)} sahifalaringizda ` +
    `<b>Followers</b> → qidiruvga <code>${escapeHtml(p.ig_username)}</code> yozing.\n` +
    `Ikkala sahifada ham bo'lsa — «Tasdiqlash», bo'lmasa — «Qayta aniqlash».`;
  return text;
}

function winnerCardKeyboard(id: number): InlineKeyboard {
  return {
    inline_keyboard: [
      [{ text: "✅ Tasdiqlash — g'olib", callback_data: `a:ok:${id}` }],
      [{ text: "❌ Shart bajarilmagan — qayta aniqlash", callback_data: `a:no:${id}` }],
    ],
  };
}

async function draw(env: Env, tg: Telegram, adminId: number, chatId: number) {
  const pending = await db.pendingParticipant(env.DB);
  if (pending) {
    await tg.sendMessage(chatId, "⏳ Avval aniqlangan g'olib hali tasdiqlanmagan:");
    await tg.sendMessage(chatId, winnerCard(env, pending, null, 0), winnerCardKeyboard(pending.id));
    return;
  }

  const ids = await db.activeParticipantIds(env.DB);
  const eligible = ids.length;
  let skipped = 0;

  for (let attempt = 0; attempt < MAX_DRAW_ATTEMPTS; attempt++) {
    if (ids.length === 0) {
      await tg.sendMessage(
        chatId,
        skipped > 0
          ? `🚫 ${skipped} ta ishtirokchi kanaldan chiqqani uchun chetlatildi. Boshqa faol ishtirokchi qolmadi.`
          : "Faol ishtirokchi yo'q.",
      );
      return;
    }
    // Tasodifiy ishtirokchini olamiz va ro'yxatdan chiqaramiz.
    const idx = secureRandomIndex(ids.length);
    const id = ids[idx];
    ids[idx] = ids[ids.length - 1];
    ids.pop();

    const p = await db.getParticipant(env.DB, id);
    if (!p || p.status !== "active") continue;

    let member: boolean;
    try {
      member = await tg.isChannelMember(channelChatId(env.CHANNEL), p.tg_id);
    } catch (e) {
      console.error("draw getChatMember:", e);
      await tg.sendMessage(
        chatId,
        `⚠️ Telegram kanal obunasini tekshirib bo'lmadi: <code>${escapeHtml(String(e))}</code>\n` +
          `Bot kanalda admin ekanini tekshiring.`,
      );
      return;
    }

    if (!member) {
      if (await db.changeStatus(env.DB, p.id, "active", "disqualified", "Telegram kanaldan chiqib ketgan")) {
        await db.logDraw(env.DB, p.id, adminId, eligible, "left_channel");
        skipped++;
      }
      continue;
    }

    if (!(await db.changeStatus(env.DB, p.id, "active", "pending"))) continue;
    await db.logDraw(env.DB, p.id, adminId, eligible, "pending");
    await tg.sendMessage(chatId, winnerCard(env, { ...p, status: "pending" }, eligible, skipped), winnerCardKeyboard(p.id));
    return;
  }

  await tg.sendMessage(
    chatId,
    `🚫 Ketma-ket ${skipped} ta ishtirokchi kanaldan chiqib ketgan ekan, ular chetlatildi.\n` +
      `«🎲 G'olibni aniqlash» tugmasini yana bir marta bosing.`,
    { inline_keyboard: [[{ text: "🎲 G'olibni aniqlash", callback_data: "a:draw" }]] },
  );
}

async function exportExcel(env: Env, tg: Telegram, chatId: number) {
  const list = await db.allParticipants(env.DB);
  const rows: (string | number | null)[][] = [
    ["№", "Ism", "Telefon", "Instagram", "Telegram username", "Telegram ID", "Manba", "Holat", "Izoh", "Ro'yxatdan o'tgan (Toshkent)"],
    ...list.map((p) => [
      p.id,
      p.full_name,
      p.phone,
      `@${p.ig_username}`,
      p.tg_username ? `@${p.tg_username}` : "",
      p.tg_id,
      p.source,
      STATUS_LABEL[p.status] ?? p.status,
      p.note,
      tashkentTime(p.created_at),
    ]),
  ];
  const date = tashkentTime(new Date().toISOString().slice(0, 19).replace("T", " ")).slice(0, 10);
  await tg.sendDocument(
    chatId,
    `ishtirokchilar_${date}.csv`,
    toExcelTsv(rows),
    `📥 Jami: <b>${list.length}</b> ta ishtirokchi`,
  );
}

async function showWinners(env: Env, tg: Telegram, chatId: number) {
  const list = await db.winners(env.DB);
  if (list.length === 0) {
    await tg.sendMessage(chatId, "Hali g'olib aniqlanmagan.");
    return;
  }
  const lines = list.map(
    (p) =>
      `${p.status === "winner" ? "🏆" : "⏳"} №${p.id} — ${escapeHtml(p.full_name)}, ${escapeHtml(p.phone)}, ` +
      `<a href="https://instagram.com/${p.ig_username}">@${escapeHtml(p.ig_username)}</a>` +
      (p.status === "pending" ? " <i>(tasdiqlanmagan)</i>" : ""),
  );
  await tg.sendMessage(chatId, `🏆 <b>G'oliblar:</b>\n\n${lines.join("\n")}`);
}

export async function handleAdminCallback(env: Env, tg: Telegram, cq: TgCallbackQuery) {
  const chatId = cq.message?.chat.id ?? cq.from.id;
  const messageId = cq.message?.message_id;
  const [, action, arg] = (cq.data ?? "").split(":");

  switch (action) {
    case "stats":
      await tg.answerCallback(cq.id, "Yangilandi");
      if (messageId) {
        try {
          await tg.editMessageText(chatId, messageId, await panelText(env), await panelKeyboard(env));
        } catch {
          // "message is not modified" — o'zgarish yo'q, muammo emas.
        }
      }
      return;

    case "toggle": {
      const open = await db.isRegistrationOpen(env.DB);
      await db.setRegistrationOpen(env.DB, !open);
      await tg.answerCallback(cq.id, open ? "Ro'yxatdan o'tish yopildi" : "Ro'yxatdan o'tish ochildi");
      if (messageId) await tg.editMessageText(chatId, messageId, await panelText(env), await panelKeyboard(env));
      return;
    }

    case "export":
      await tg.answerCallback(cq.id, "Fayl tayyorlanmoqda...");
      await exportExcel(env, tg, chatId);
      return;

    case "winners":
      await tg.answerCallback(cq.id);
      await showWinners(env, tg, chatId);
      return;

    case "draw":
      await tg.answerCallback(cq.id, "Aniqlanmoqda...");
      await draw(env, tg, cq.from.id, chatId);
      return;

    case "ok": {
      const id = Number(arg);
      const p = await db.getParticipant(env.DB, id);
      if (!p || !(await db.changeStatus(env.DB, id, "pending", "winner"))) {
        await tg.answerCallback(cq.id, "Bu ishtirokchi allaqachon ko'rib chiqilgan", true);
        return;
      }
      await db.logDraw(env.DB, id, cq.from.id, 0, "confirmed");
      await tg.answerCallback(cq.id, "G'olib tasdiqlandi!");
      if (messageId) {
        await tg.editMessageText(
          chatId,
          messageId,
          winnerCard(env, p, null, 0).split("\n\n✅ Telegram")[0] + "\n\n🏆 <b>G'OLIB TASDIQLANDI</b>",
        );
      }
      let notified = true;
      try {
        await tg.sendMessage(p.tg_id, T.winnerMessage);
      } catch (e) {
        console.error("g'olibga xabar yuborilmadi:", e);
        notified = false;
      }
      await tg.sendMessage(
        chatId,
        notified
          ? `✅ G'olibga bot orqali tabrik xabari yuborildi. Telefon: <b>${escapeHtml(p.phone)}</b>`
          : `⚠️ G'olibga xabar yuborib bo'lmadi (botni bloklagan bo'lishi mumkin). Telefon orqali bog'laning: <b>${escapeHtml(p.phone)}</b>`,
      );
      return;
    }

    case "no": {
      const id = Number(arg);
      const p = await db.getParticipant(env.DB, id);
      if (!p || !(await db.changeStatus(env.DB, id, "pending", "disqualified", "Instagram sharti bajarilmagan"))) {
        await tg.answerCallback(cq.id, "Bu ishtirokchi allaqachon ko'rib chiqilgan", true);
        return;
      }
      await db.logDraw(env.DB, id, cq.from.id, 0, "rejected_instagram");
      await tg.answerCallback(cq.id, "Chetlatildi, yangi g'olib aniqlanmoqda...");
      if (messageId) {
        await tg.editMessageText(
          chatId,
          messageId,
          winnerCard(env, p, null, 0).split("\n\n✅ Telegram")[0] + "\n\n❌ <b>Chetlatildi: Instagram sharti bajarilmagan</b>",
        );
      }
      await draw(env, tg, cq.from.id, chatId);
      return;
    }

    default:
      await tg.answerCallback(cq.id);
  }
}
