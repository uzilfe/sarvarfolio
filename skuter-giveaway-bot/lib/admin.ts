import type { Ctx } from "./handler";
import { code, PHONE_KEYBOARD, T } from "./texts";
import type { InlineKeyboard, Participant, Pending, StatusRecord, TgCallbackQuery } from "./types";
import { channelChatId, escapeHtml, secureRandomIndex, toExcelTsv } from "./utils";

/** Bitta bosishda nechta ishtirokchini kanal obunasi bo'yicha tekshirish mumkin. */
const MAX_DRAW_ATTEMPTS = 20;

/** ISO vaqt → Toshkent vaqti "YYYY-MM-DD HH:MM". */
function tashkentTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Date(d.getTime() + 5 * 3600_000).toISOString().replace("T", " ").slice(0, 16);
}

const fullName = (p: Pick<Participant, "first_name" | "last_name">) =>
  [p.first_name, p.last_name].filter(Boolean).join(" ");

async function isAdminId(ctx: Ctx, id: number) {
  return ctx.cfg.adminIds.has(id) || (await ctx.store.getAdmins()).includes(id);
}

export async function allAdminIds(ctx: Ctx): Promise<number[]> {
  return [...new Set([...ctx.cfg.adminIds, ...(await ctx.store.getAdmins())])];
}

// ---------------- Panel ----------------

async function panelText(ctx: Ctx): Promise<string> {
  const [list, statuses, pending, closed] = await Promise.all([
    ctx.store.listParticipants(),
    ctx.store.getStatuses(),
    ctx.store.getPending(),
    ctx.store.isClosed(),
  ]);
  const today = tashkentTime(new Date().toISOString()).slice(0, 10);
  const todayCount = list.filter((p) => tashkentTime(p.createdAt).startsWith(today)).length;
  let winners = 0;
  let disq = 0;
  for (const s of statuses.values()) s.status === "winner" ? winners++ : disq++;
  const active = list.length - statuses.size - (pending ? 1 : 0);
  return (
    `🛠 <b>Admin panel</b>\n\n` +
    `Ro'yxatdan o'tish: ${closed ? "🔴 <b>yopiq</b>" : "🟢 <b>ochiq</b>"}\n\n` +
    `👥 Jami ishtirokchilar: <b>${list.length}</b>\n` +
    `📅 Bugun qo'shilgan: <b>${todayCount}</b>\n` +
    `✅ Faol (qur'ada qatnashadi): <b>${Math.max(active, 0)}</b>\n` +
    `🚫 Chetlatilgan: <b>${disq}</b>\n` +
    `🏆 G'olib: <b>${winners}</b>${pending ? " (+1 tekshiruvda)" : ""}\n\n` +
    `<i>Qaysi havoladan kelgani (stories/reels/bio) Excel faylda ko'rinadi.</i>`
  );
}

async function panelKeyboard(ctx: Ctx): Promise<InlineKeyboard> {
  const closed = await ctx.store.isClosed();
  return {
    inline_keyboard: [
      [{ text: "🔄 Yangilash", callback_data: "a:stats" }],
      [{ text: "📥 Excel'ga yuklab olish", callback_data: "a:export" }],
      [{ text: "🎲 G'olibni aniqlash", callback_data: "a:draw" }],
      [{ text: "🏆 G'oliblar ro'yxati", callback_data: "a:winners" }],
      [
        closed
          ? { text: "🟢 Ro'yxatdan o'tishni ochish", callback_data: "a:toggle" }
          : { text: "🔴 Ro'yxatdan o'tishni yopish", callback_data: "a:toggle" },
      ],
    ],
  };
}

export async function showPanel(ctx: Ctx, chatId: number) {
  await ctx.tg.sendMessage(chatId, await panelText(ctx), await panelKeyboard(ctx));
}

// ---------------- G'olib kartasi ----------------

function winnerInfo(p: Participant, extra: { phone: string | null; ig: string | null }): string {
  return (
    `🎟 Kod: <b>${code(p.tg_id)}</b>\n` +
    `👤 Telegram: <a href="tg://user?id=${p.tg_id}">${escapeHtml(fullName(p))}</a>` +
    (p.tg_username ? ` (@${escapeHtml(p.tg_username)})` : " <i>(username yo'q)</i>") +
    `\n🆔 Telegram ID: <code>${p.tg_id}</code>\n` +
    `📱 Telefon: ${extra.phone ? `<b>${escapeHtml(extra.phone)}</b>` : "⏳ <i>kutilmoqda</i>"}\n` +
    `📸 Instagram: ${
      extra.ig ? `<a href="https://instagram.com/${extra.ig}">@${escapeHtml(extra.ig)}</a>` : "⏳ <i>kutilmoqda</i>"
    }\n` +
    `📍 Manba: ${escapeHtml(p.source)}\n` +
    `🕒 Qatnashgan vaqti: ${tashkentTime(p.created_at)}`
  );
}

function checkInstructions(ctx: Ctx, ig: string | null): string {
  if (!ig) return `\n\n⏳ G'olib Instagram username'ini yuborishi kutilmoqda. Yuborgach, shu yerga xabar keladi.`;
  return (
    `\n\n👉 <b>Instagram'ni qo'lda tekshiring:</b>\n` +
    `@${escapeHtml(ctx.cfg.instagram1)} va @${escapeHtml(ctx.cfg.instagram2)} sahifalaringizda ` +
    `<b>Followers</b> → qidiruvga <code>${escapeHtml(ig)}</code> yozing.\n` +
    `Ikkala sahifada ham bo'lsa — «Tasdiqlash», bo'lmasa — «Qayta aniqlash».`
  );
}

function winnerCardKeyboard(tgId: number): InlineKeyboard {
  return {
    inline_keyboard: [
      [{ text: "✅ Tasdiqlash — g'olib", callback_data: `a:ok:${tgId}` }],
      [{ text: "❌ Shart bajarilmagan — qayta aniqlash", callback_data: `a:no:${tgId}` }],
    ],
  };
}

/** Ishtirokchi ma'lumoti; Telegram'dan eng yangi ism/username bilan to'ldiriladi. */
async function participantFresh(ctx: Ctx, tgId: number): Promise<Participant> {
  const stored = await ctx.store.getParticipant(tgId);
  const fresh = await ctx.tg.getUser(tgId);
  const base: Participant = stored ?? {
    tg_id: tgId,
    tg_username: null,
    first_name: String(tgId),
    last_name: null,
    source: "?",
    created_at: new Date().toISOString(),
  };
  if (!fresh) return base;
  return {
    ...base,
    tg_username: fresh.username ?? base.tg_username,
    first_name: fresh.first_name ?? base.first_name,
    last_name: fresh.last_name ?? base.last_name,
  };
}

/** G'olib telefon yoki Instagram yuborganda barcha adminlarga xabar beradi. */
export async function notifyAdminsWinnerInfo(ctx: Ctx, pending: Pending) {
  const p = await participantFresh(ctx, pending.tg_id);
  const text = `📩 <b>G'olib ma'lumot yubordi</b>\n\n${winnerInfo(p, pending)}${checkInstructions(ctx, pending.ig)}`;
  for (const adminId of await allAdminIds(ctx)) {
    await ctx.tg.sendMessage(adminId, text, winnerCardKeyboard(p.tg_id)).catch((e) => console.error("admin notify:", e));
  }
}

// ---------------- Qur'a ----------------

async function draw(ctx: Ctx, chatId: number) {
  const { tg, store, cfg } = ctx;

  const pending = await store.getPending();
  if (pending) {
    const p = await participantFresh(ctx, pending.tg_id);
    await tg.sendMessage(
      chatId,
      `⏳ <b>Avval aniqlangan g'olib hali tasdiqlanmagan:</b>\n\n${winnerInfo(p, pending)}${checkInstructions(ctx, pending.ig)}`,
      winnerCardKeyboard(p.tg_id),
    );
    return;
  }

  const [list, statuses] = await Promise.all([store.listParticipants(), store.getStatuses()]);
  const ids = list.map((x) => x.tgId).filter((id) => !statuses.has(id));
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
    // Kriptografik random bilan tanlaymiz va ro'yxatdan chiqaramiz.
    const idx = secureRandomIndex(ids.length);
    const tgId = ids[idx];
    ids[idx] = ids[ids.length - 1];
    ids.pop();

    let member: boolean;
    try {
      member = await tg.isChannelMember(channelChatId(cfg.channel), tgId);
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
      await store.setStatus(tgId, {
        status: "disqualified",
        note: "Qur'a paytida Telegram kanaldan chiqib ketgan",
        phone: null,
        ig: null,
        at: new Date().toISOString(),
      });
      skipped++;
      continue;
    }

    const newPending: Pending = { tg_id: tgId, step: "phone", phone: null, ig: null, drawn_at: new Date().toISOString() };
    await store.setPending(newPending);
    let delivered = true;
    try {
      await tg.sendMessage(tgId, T.winnerSelected(tgId), PHONE_KEYBOARD);
    } catch (e) {
      console.error("g'olibga xabar yuborilmadi:", e);
      delivered = false;
    }

    const p = await participantFresh(ctx, tgId);
    let text =
      `🎲 <b>G'olib aniqlandi!</b> (tasdiqlash kutilmoqda)\n\n${winnerInfo(p, newPending)}\n\n` +
      `👥 Qur'ada qatnashgan faol ishtirokchilar: <b>${eligible}</b>\n`;
    if (skipped > 0) text += `🚫 Telegram kanaldan chiqib ketgani uchun chetlatildi: <b>${skipped}</b> ta\n`;
    text += `✅ Telegram kanal obunasi tasdiqlandi.\n\n`;
    text += delivered
      ? `📨 G'olibga bot orqali xabar yuborildi: telefon raqami va Instagram username so'raldi. ` +
        `Javob kelishi bilan sizga yuboriladi.`
      : `⚠️ <b>G'olibga xabar yetib bormadi</b> (botni bloklagan bo'lishi mumkin). ` +
        (p.tg_username
          ? `Telegram orqali @${escapeHtml(p.tg_username)} ga yozib ko'ring yoki qayta aniqlang.`
          : `Uning Telegram username'i yo'q — bog'lanish imkoni bo'lmasa, qayta aniqlang.`);
    await tg.sendMessage(chatId, text, winnerCardKeyboard(tgId));
    return;
  }

  await tg.sendMessage(
    chatId,
    `🚫 Ketma-ket ${skipped} ta ishtirokchi kanaldan chiqib ketgan ekan, ular chetlatildi.\n` +
      `«🎲 G'olibni aniqlash» tugmasini yana bir marta bosing.`,
    { inline_keyboard: [[{ text: "🎲 G'olibni aniqlash", callback_data: "a:draw" }]] },
  );
}

// ---------------- Excel ----------------

async function exportExcel(ctx: Ctx, chatId: number) {
  const { store, tg } = ctx;
  const [list, statuses, pending] = await Promise.all([store.listParticipants(), store.getStatuses(), store.getPending()]);

  // Fayllarni 25 tadan parallel o'qiymiz.
  const records: Participant[] = [];
  for (let i = 0; i < list.length; i += 25) {
    const batch = await Promise.all(list.slice(i, i + 25).map((x) => store.getParticipant(x.tgId)));
    for (const r of batch) if (r) records.push(r);
  }
  records.sort((a, b) => a.created_at.localeCompare(b.created_at));

  const statusLabel = (id: number) => {
    if (pending?.tg_id === id) return "Tekshiruvda (g'olib)";
    const s = statuses.get(id);
    return s ? (s.status === "winner" ? "G'olib" : "Chetlatilgan") : "Faol";
  };
  const rows: (string | number | null)[][] = [
    ["№", "Kod", "Ism (Telegram)", "Telegram username", "Telegram ID", "Manba", "Holat", "Telefon (g'olib)", "Instagram (g'olib)", "Izoh", "Qatnashgan vaqti (Toshkent)"],
    ...records.map((p, i) => {
      const s: Partial<StatusRecord> = statuses.get(p.tg_id) ?? (pending?.tg_id === p.tg_id ? pending : {});
      return [
        i + 1,
        code(p.tg_id),
        fullName(p),
        p.tg_username ? `@${p.tg_username}` : "",
        p.tg_id,
        p.source,
        statusLabel(p.tg_id),
        s.phone ?? "",
        s.ig ? `@${s.ig}` : "",
        s.note ?? "",
        tashkentTime(p.created_at),
      ];
    }),
  ];
  const date = tashkentTime(new Date().toISOString()).slice(0, 10);
  await tg.sendDocument(chatId, `ishtirokchilar_${date}.csv`, toExcelTsv(rows), `📥 Jami: <b>${records.length}</b> ta ishtirokchi`);
}

async function showWinners(ctx: Ctx, chatId: number) {
  const [statuses, pending] = await Promise.all([ctx.store.getStatuses(), ctx.store.getPending()]);
  const blocks: string[] = [];
  for (const [id, s] of statuses) {
    if (s.status !== "winner") continue;
    blocks.push(`🏆 <b>G'olib</b>\n${winnerInfo(await participantFresh(ctx, id), s)}`);
  }
  if (pending) blocks.push(`⏳ <b>Tasdiqlanmagan</b>\n${winnerInfo(await participantFresh(ctx, pending.tg_id), pending)}`);
  await ctx.tg.sendMessage(chatId, blocks.length ? blocks.join("\n\n") : "Hali g'olib aniqlanmagan.");
}

// ---------------- Tugmalar ----------------

export async function handleAdminCallback(ctx: Ctx, cq: TgCallbackQuery) {
  const { tg, store } = ctx;
  if (!(await isAdminId(ctx, cq.from.id))) {
    await tg.answerCallback(cq.id, "Ruxsat yo'q", true);
    return;
  }
  const chatId = cq.message?.chat.id ?? cq.from.id;
  const messageId = cq.message?.message_id;
  const [, action, arg] = (cq.data ?? "").split(":");

  switch (action) {
    case "stats":
      await tg.answerCallback(cq.id, "Yangilandi");
      if (messageId) {
        await tg.editMessageText(chatId, messageId, await panelText(ctx), await panelKeyboard(ctx)).catch(() => {});
      }
      return;

    case "toggle": {
      const closed = await store.isClosed();
      await store.setClosed(!closed);
      await tg.answerCallback(cq.id, closed ? "Ro'yxatdan o'tish ochildi" : "Ro'yxatdan o'tish yopildi");
      if (messageId) await tg.editMessageText(chatId, messageId, await panelText(ctx), await panelKeyboard(ctx)).catch(() => {});
      return;
    }

    case "export":
      await tg.answerCallback(cq.id, "Fayl tayyorlanmoqda...");
      await exportExcel(ctx, chatId);
      return;

    case "winners":
      await tg.answerCallback(cq.id);
      await showWinners(ctx, chatId);
      return;

    case "draw":
      await tg.answerCallback(cq.id, "Aniqlanmoqda...");
      await draw(ctx, chatId);
      return;

    case "ok":
    case "no": {
      const tgId = Number(arg);
      const pending = await store.getPending();
      if (!pending || pending.tg_id !== tgId) {
        await tg.answerCallback(cq.id, "Bu ishtirokchi allaqachon ko'rib chiqilgan", true);
        return;
      }
      const confirm = action === "ok";
      await store.setStatus(tgId, {
        status: confirm ? "winner" : "disqualified",
        note: confirm ? null : "Shartlar bajarilmagan (admin tekshiruvi)",
        phone: pending.phone,
        ig: pending.ig,
        at: new Date().toISOString(),
      });
      await store.setPending(null);
      const p = await participantFresh(ctx, tgId);
      await tg.answerCallback(cq.id, confirm ? "G'olib tasdiqlandi!" : "Chetlatildi, yangi g'olib aniqlanmoqda...");
      if (messageId) {
        const head = confirm ? "🏆 <b>G'OLIB TASDIQLANDI</b>" : "❌ <b>Chetlatildi: shartlar bajarilmagan</b>";
        await tg.editMessageText(chatId, messageId, `${head}\n\n${winnerInfo(p, pending)}`).catch(() => {});
      }

      if (confirm) {
        let notified = true;
        try {
          await tg.sendMessage(tgId, T.winnerConfirmed, { remove_keyboard: true });
        } catch (e) {
          console.error("g'olibga xabar yuborilmadi:", e);
          notified = false;
        }
        await tg.sendMessage(
          chatId,
          notified
            ? "✅ G'olibga bot orqali tabrik xabari yuborildi."
            : "⚠️ G'olibga xabar yuborib bo'lmadi (botni bloklagan bo'lishi mumkin). Telefon yoki Telegram orqali bog'laning.",
        );
      } else {
        await tg.sendMessage(tgId, T.winnerRejected, { remove_keyboard: true }).catch(() => {});
        await draw(ctx, chatId);
      }
      return;
    }

    default:
      await tg.answerCallback(cq.id);
  }
}

export { isAdminId };
