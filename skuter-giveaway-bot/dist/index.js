var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });

// src/db.ts
var SCHEMA = [
  `CREATE TABLE IF NOT EXISTS participants (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tg_id INTEGER NOT NULL UNIQUE,
    tg_username TEXT,
    full_name TEXT NOT NULL,
    phone TEXT NOT NULL UNIQUE,
    ig_username TEXT NOT NULL UNIQUE,
    source TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'active',
    note TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  `CREATE INDEX IF NOT EXISTS idx_participants_status ON participants(status)`,
  `CREATE TABLE IF NOT EXISTS user_states (
    tg_id INTEGER PRIMARY KEY,
    state TEXT NOT NULL,
    data TEXT NOT NULL DEFAULT '{}',
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS draws (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    participant_id INTEGER NOT NULL,
    admin_id INTEGER NOT NULL,
    eligible_count INTEGER NOT NULL,
    result TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`
];
var schemaReady = false;
async function ensureSchema(db) {
  if (schemaReady) return;
  await db.batch(SCHEMA.map((sql) => db.prepare(sql)));
  schemaReady = true;
}
__name(ensureSchema, "ensureSchema");
async function getState(db, tgId) {
  const row = await db.prepare("SELECT state, data FROM user_states WHERE tg_id = ?").bind(tgId).first();
  return row ? { state: row.state, data: JSON.parse(row.data) } : null;
}
__name(getState, "getState");
async function setState(db, tgId, state) {
  await db.prepare(
    `INSERT INTO user_states (tg_id, state, data, updated_at) VALUES (?, ?, ?, datetime('now'))
       ON CONFLICT(tg_id) DO UPDATE SET state = excluded.state, data = excluded.data, updated_at = excluded.updated_at`
  ).bind(tgId, state.state, JSON.stringify(state.data)).run();
}
__name(setState, "setState");
async function clearState(db, tgId) {
  await db.prepare("DELETE FROM user_states WHERE tg_id = ?").bind(tgId).run();
}
__name(clearState, "clearState");
async function isRegistrationOpen(db) {
  const row = await db.prepare("SELECT value FROM settings WHERE key = 'registration_open'").first();
  return row?.value !== "0";
}
__name(isRegistrationOpen, "isRegistrationOpen");
async function setRegistrationOpen(db, open) {
  await db.prepare(
    `INSERT INTO settings (key, value) VALUES ('registration_open', ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`
  ).bind(open ? "1" : "0").run();
}
__name(setRegistrationOpen, "setRegistrationOpen");
function getParticipantByTg(db, tgId) {
  return db.prepare("SELECT * FROM participants WHERE tg_id = ?").bind(tgId).first();
}
__name(getParticipantByTg, "getParticipantByTg");
function getParticipant(db, id) {
  return db.prepare("SELECT * FROM participants WHERE id = ?").bind(id).first();
}
__name(getParticipant, "getParticipant");
async function isPhoneTaken(db, phone, exceptTgId) {
  const row = await db.prepare("SELECT 1 FROM participants WHERE phone = ? AND tg_id != ?").bind(phone, exceptTgId).first();
  return row !== null;
}
__name(isPhoneTaken, "isPhoneTaken");
async function isInstagramTaken(db, ig, exceptTgId) {
  const row = await db.prepare("SELECT 1 FROM participants WHERE ig_username = ? AND tg_id != ?").bind(ig, exceptTgId).first();
  return row !== null;
}
__name(isInstagramTaken, "isInstagramTaken");
async function insertParticipant(db, p) {
  try {
    const row = await db.prepare(
      `INSERT INTO participants (tg_id, tg_username, full_name, phone, ig_username, source)
         VALUES (?, ?, ?, ?, ?, ?) RETURNING id`
    ).bind(p.tgId, p.tgUsername ?? null, p.fullName, p.phone, p.ig, p.source).first();
    return { ok: true, id: row.id };
  } catch (e) {
    const msg = String(e);
    if (msg.includes("participants.tg_id")) return { ok: false, reason: "tg" };
    if (msg.includes("participants.phone")) return { ok: false, reason: "phone" };
    if (msg.includes("participants.ig_username")) return { ok: false, reason: "instagram" };
    throw e;
  }
}
__name(insertParticipant, "insertParticipant");
async function activeParticipantIds(db) {
  const { results } = await db.prepare("SELECT id FROM participants WHERE status = 'active'").all();
  return results.map((r) => r.id);
}
__name(activeParticipantIds, "activeParticipantIds");
function pendingParticipant(db) {
  return db.prepare("SELECT * FROM participants WHERE status = 'pending' LIMIT 1").first();
}
__name(pendingParticipant, "pendingParticipant");
async function changeStatus(db, id, from, to, note) {
  const res = await db.prepare("UPDATE participants SET status = ?, note = COALESCE(?, note) WHERE id = ? AND status = ?").bind(to, note ?? null, id, from).run();
  return res.meta.changes > 0;
}
__name(changeStatus, "changeStatus");
async function logDraw(db, participantId, adminId, eligible, result) {
  await db.prepare("INSERT INTO draws (participant_id, admin_id, eligible_count, result) VALUES (?, ?, ?, ?)").bind(participantId, adminId, eligible, result).run();
}
__name(logDraw, "logDraw");
async function stats(db) {
  const [byStatus, bySource, today] = await db.batch([
    db.prepare("SELECT status AS k, COUNT(*) AS n FROM participants GROUP BY status"),
    db.prepare("SELECT source AS k, COUNT(*) AS n FROM participants GROUP BY source ORDER BY n DESC"),
    db.prepare("SELECT 'today' AS k, COUNT(*) AS n FROM participants WHERE date(created_at) = date('now')")
  ]);
  const status = {};
  let total = 0;
  for (const r of byStatus.results) {
    status[r.k] = r.n;
    total += r.n;
  }
  return {
    total,
    status,
    sources: bySource.results,
    today: today.results[0]?.n ?? 0
  };
}
__name(stats, "stats");
async function allParticipants(db) {
  const { results } = await db.prepare("SELECT * FROM participants ORDER BY id").all();
  return results;
}
__name(allParticipants, "allParticipants");
async function winners(db) {
  const { results } = await db.prepare("SELECT * FROM participants WHERE status IN ('winner', 'pending') ORDER BY id").all();
  return results;
}
__name(winners, "winners");

// src/utils.ts
var IG_RE = /^(?!\.)(?!.*\.\.)[a-z0-9._]{1,30}(?<!\.)$/;
var IG_NON_PROFILE = /* @__PURE__ */ new Set(["p", "reel", "reels", "explore", "tv", "accounts", "direct", "about", "developer", "stories"]);
function parseInstagramUsername(text) {
  if (!text) return null;
  let value = text.trim().toLowerCase();
  const linkMatch = value.match(/(?:instagram\.com|instagr\.am)\/(.*)$/);
  if (linkMatch) {
    const path = linkMatch[1].split(/[?#]/)[0];
    const segments = path.split("/").filter(Boolean);
    if (segments.length === 0) return null;
    if (segments[0] === "stories" && segments.length > 1) {
      value = segments[1];
    } else if (IG_NON_PROFILE.has(segments[0])) {
      return null;
    } else {
      value = segments[0];
    }
  }
  value = value.trim().replace(/^@+/, "").trim();
  return IG_RE.test(value) ? value : null;
}
__name(parseInstagramUsername, "parseInstagramUsername");
function normalizePhone(phone) {
  const digits = phone.replace(/\D/g, "");
  return digits ? `+${digits}` : "";
}
__name(normalizePhone, "normalizePhone");
function parseSource(payload) {
  if (payload && /^[A-Za-z0-9_-]{1,32}$/.test(payload)) return payload.toLowerCase();
  return "direct";
}
__name(parseSource, "parseSource");
function escapeHtml(text) {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
__name(escapeHtml, "escapeHtml");
function parseAdminIds(raw) {
  const ids = /* @__PURE__ */ new Set();
  for (const part of (raw ?? "").split(",")) {
    const n = Number(part.trim());
    if (part.trim() && Number.isSafeInteger(n)) ids.add(n);
  }
  return ids;
}
__name(parseAdminIds, "parseAdminIds");
function channelChatId(raw) {
  let value = raw.trim();
  if (/^-?\d+$/.test(value)) return Number(value);
  value = value.replace(/^https?:\/\/t\.me\//, "");
  return value.startsWith("@") ? value : `@${value}`;
}
__name(channelChatId, "channelChatId");
function channelUrl(channel, explicitUrl) {
  if (explicitUrl?.trim()) return explicitUrl.trim();
  const id = channelChatId(channel);
  return typeof id === "string" ? `https://t.me/${id.slice(1)}` : "https://t.me/";
}
__name(channelUrl, "channelUrl");
function secureRandomIndex(n) {
  if (!Number.isInteger(n) || n <= 0) throw new Error("n musbat butun son bo'lishi kerak");
  const limit = Math.floor(4294967296 / n) * n;
  const buf = new Uint32Array(1);
  for (; ; ) {
    crypto.getRandomValues(buf);
    if (buf[0] < limit) return buf[0] % n;
  }
}
__name(secureRandomIndex, "secureRandomIndex");
function toExcelTsv(rows) {
  const clean = /* @__PURE__ */ __name((v) => String(v ?? "").replace(/[\t\r\n]+/g, " "), "clean");
  const text = rows.map((r) => r.map(clean).join("	")).join("\r\n");
  const out = new Uint8Array(2 + text.length * 2);
  out[0] = 255;
  out[1] = 254;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    out[2 + i * 2] = code & 255;
    out[3 + i * 2] = code >> 8;
  }
  return out;
}
__name(toExcelTsv, "toExcelTsv");

// src/texts.ts
var T = {
  welcome: /* @__PURE__ */ __name((ig1, ig2) => `\u{1F6F5} <b>Skuter yutib olish tanlovi!</b>

Ishtirok etish uchun 3 ta shart:
1\uFE0F\u20E3 Instagram: <b>@${escapeHtml(ig1)}</b> sahifasiga obuna bo'ling
2\uFE0F\u20E3 Instagram: <b>@${escapeHtml(ig2)}</b> sahifasiga obuna bo'ling
3\uFE0F\u20E3 Telegram kanalimizga obuna bo'ling

\u26A0\uFE0F Instagram obunasi g'olib aniqlanganda tekshiriladi. Shartni bajarmagan bo'lsangiz, sovg'a boshqa ishtirokchiga o'tadi. G'olib aniqlanguncha obunadan chiqmang.

Obuna bo'lgach, pastdagi <b>\xAB\u2705 Obuna bo'ldim\xBB</b> tugmasini bosing.`, "welcome"),
  notSubscribed: "\u274C Siz hali Telegram kanalimizga obuna bo'lmagansiz. Obuna bo'lib, qayta bosing.",
  subscribedOk: "\u2705 Telegram obunasi tasdiqlandi!",
  askName: "\u270D\uFE0F Ism va familiyangizni yozing:\n\n<i>Masalan: Aziz Karimov</i>",
  badName: "\u2757 Iltimos, ism va familiyangizni to'g'ri yozing (2\u201364 belgi).",
  askPhone: "\u{1F4F1} Telefon raqamingizni pastdagi <b>\xAB\u{1F4F1} Raqamni yuborish\xBB</b> tugmasi orqali yuboring.",
  phoneButton: "\u{1F4F1} Raqamni yuborish",
  badPhone: "\u2757 Iltimos, raqamni faqat pastdagi <b>\xAB\u{1F4F1} Raqamni yuborish\xBB</b> tugmasi orqali yuboring.",
  phoneTaken: "\u2757 Bu telefon raqam bilan allaqachon ro'yxatdan o'tilgan.",
  askInstagram: "\u{1F4F8} Instagram username'ingizni yozing.\n\n<i>Masalan: @aziz_karimov yoki profilingiz havolasi.\nBilmasangiz: Instagram'da profilingizni oching, eng tepadagi nom \u2014 sizning username'ingiz.</i>",
  badInstagram: "\u2757 Username noto'g'ri. Unda faqat lotin harflari, raqamlar, nuqta (.) va pastki chiziq (_) bo'ladi.\nQaytadan yozing, masalan: <code>aziz_karimov</code>",
  instagramTaken: "\u2757 Bu Instagram akkaunt bilan allaqachon boshqa odam ro'yxatdan o'tgan.",
  confirm: /* @__PURE__ */ __name((name, phone, ig) => `Ma'lumotlaringizni tekshiring:

\u{1F464} Ism: <b>${escapeHtml(name)}</b>
\u{1F4F1} Telefon: <b>${escapeHtml(phone)}</b>
\u{1F4F8} Instagram: <b>@${escapeHtml(ig)}</b>

Hammasi to'g'rimi?`, "confirm"),
  confirmYes: "\u2705 Ha, to'g'ri",
  confirmEdit: "\u270F\uFE0F Qaytadan to'ldirish",
  registered: /* @__PURE__ */ __name((id) => `\u{1F389} <b>Tabriklaymiz, siz ro'yxatdan o'tdingiz!</b>

\u{1F39F} Ishtirok raqamingiz: <b>\u2116${id}</b>

G'olib tasodifiy tarzda aniqlanadi. Natijalarni kanalimizda kuzatib boring.
\u26A0\uFE0F G'olib aniqlanguncha Instagram va Telegram sahifalarimizdan obunadan chiqmang!`, "registered"),
  alreadyRegistered: /* @__PURE__ */ __name((id, ig) => `Siz allaqachon ro'yxatdan o'tgansiz \u2705

\u{1F39F} Ishtirok raqamingiz: <b>\u2116${id}</b>
\u{1F4F8} Instagram: <b>@${escapeHtml(ig)}</b>`, "alreadyRegistered"),
  registrationClosed: "\u26D4 Tanlovda ro'yxatdan o'tish yakunlangan. Kanalimizni kuzatib boring!",
  pressStart: "Tanlovda qatnashish uchun /start buyrug'ini bosing.",
  techError: "\u26A0\uFE0F Texnik xatolik yuz berdi. Birozdan so'ng qayta urinib ko'ring.",
  subscribeButton: "\u2705 Obuna bo'ldim",
  winnerMessage: "\u{1F389}\u{1F389}\u{1F389} <b>Tabriklaymiz! Siz tanlov g'olibi bo'ldingiz!</b>\n\n\u{1F6F5} Skuterni topshirish bo'yicha tez orada siz bilan bog'lanamiz."
};

// src/admin.ts
var MAX_DRAW_ATTEMPTS = 20;
var STATUS_LABEL = {
  active: "Faol",
  pending: "Tekshiruvda (g'olib)",
  winner: "G'olib",
  disqualified: "Chetlatilgan"
};
function tashkentTime(utc) {
  const d = /* @__PURE__ */ new Date(utc.replace(" ", "T") + "Z");
  if (Number.isNaN(d.getTime())) return utc;
  return new Date(d.getTime() + 5 * 36e5).toISOString().replace("T", " ").slice(0, 16);
}
__name(tashkentTime, "tashkentTime");
async function panelText(env) {
  const s = await stats(env.DB);
  const open = await isRegistrationOpen(env.DB);
  const sources = s.sources.length ? s.sources.map((r) => `   \u2022 ${escapeHtml(r.k)}: <b>${r.n}</b>`).join("\n") : "   \u2014";
  return `\u{1F6E0} <b>Admin panel</b>

Ro'yxatdan o'tish: ${open ? "\u{1F7E2} <b>ochiq</b>" : "\u{1F534} <b>yopiq</b>"}

\u{1F465} Jami ishtirokchilar: <b>${s.total}</b>
\u{1F4C5} Bugun qo'shilgan: <b>${s.today}</b>
\u2705 Faol: <b>${s.status.active ?? 0}</b>
\u{1F6AB} Chetlatilgan: <b>${s.status.disqualified ?? 0}</b>
\u{1F3C6} G'olib: <b>${(s.status.winner ?? 0) + (s.status.pending ?? 0)}</b>

\u{1F4CD} Qayerdan kelgan:
${sources}`;
}
__name(panelText, "panelText");
async function panelKeyboard(env) {
  const open = await isRegistrationOpen(env.DB);
  return {
    inline_keyboard: [
      [{ text: "\u{1F504} Yangilash", callback_data: "a:stats" }],
      [{ text: "\u{1F4E5} Excel'ga yuklab olish", callback_data: "a:export" }],
      [{ text: "\u{1F3B2} G'olibni aniqlash", callback_data: "a:draw" }],
      [{ text: "\u{1F3C6} G'oliblar ro'yxati", callback_data: "a:winners" }],
      [
        open ? { text: "\u{1F534} Ro'yxatdan o'tishni yopish", callback_data: "a:toggle" } : { text: "\u{1F7E2} Ro'yxatdan o'tishni ochish", callback_data: "a:toggle" }
      ]
    ]
  };
}
__name(panelKeyboard, "panelKeyboard");
async function showPanel(env, tg, chatId) {
  await tg.sendMessage(chatId, await panelText(env), await panelKeyboard(env));
}
__name(showPanel, "showPanel");
function winnerCard(env, p, eligible, skipped) {
  const tgLink = p.tg_username ? `<a href="tg://user?id=${p.tg_id}">${escapeHtml(p.full_name)}</a> (@${escapeHtml(p.tg_username)})` : `<a href="tg://user?id=${p.tg_id}">${escapeHtml(p.full_name)}</a>`;
  let text = `\u{1F3B2} <b>G'olib aniqlandi!</b> (tasdiqlash kutilmoqda)

\u{1F39F} Raqam: <b>\u2116${p.id}</b>
\u{1F464} Ism: <b>${escapeHtml(p.full_name)}</b>
\u{1F4F1} Telefon: <b>${escapeHtml(p.phone)}</b>
\u{1F4F8} Instagram: <a href="https://instagram.com/${p.ig_username}">@${escapeHtml(p.ig_username)}</a>
\u{1F4AC} Telegram: ${tgLink}
\u{1F4CD} Manba: ${escapeHtml(p.source)}
\u{1F552} Ro'yxatdan o'tgan: ${tashkentTime(p.created_at)}
`;
  if (eligible !== null) text += `
\u{1F465} Qur'ada qatnashgan faol ishtirokchilar: <b>${eligible}</b>
`;
  if (skipped > 0) text += `\u{1F6AB} Telegram kanaldan chiqib ketgani uchun chetlatildi: <b>${skipped}</b> ta
`;
  text += `
\u2705 Telegram kanal obunasi tasdiqlandi.

\u{1F449} <b>Endi Instagram'ni qo'lda tekshiring:</b>
@${escapeHtml(env.INSTAGRAM_1)} va @${escapeHtml(env.INSTAGRAM_2)} sahifalaringizda <b>Followers</b> \u2192 qidiruvga <code>${escapeHtml(p.ig_username)}</code> yozing.
Ikkala sahifada ham bo'lsa \u2014 \xABTasdiqlash\xBB, bo'lmasa \u2014 \xABQayta aniqlash\xBB.`;
  return text;
}
__name(winnerCard, "winnerCard");
function winnerCardKeyboard(id) {
  return {
    inline_keyboard: [
      [{ text: "\u2705 Tasdiqlash \u2014 g'olib", callback_data: `a:ok:${id}` }],
      [{ text: "\u274C Shart bajarilmagan \u2014 qayta aniqlash", callback_data: `a:no:${id}` }]
    ]
  };
}
__name(winnerCardKeyboard, "winnerCardKeyboard");
async function draw(env, tg, adminId, chatId) {
  const pending = await pendingParticipant(env.DB);
  if (pending) {
    await tg.sendMessage(chatId, "\u23F3 Avval aniqlangan g'olib hali tasdiqlanmagan:");
    await tg.sendMessage(chatId, winnerCard(env, pending, null, 0), winnerCardKeyboard(pending.id));
    return;
  }
  const ids = await activeParticipantIds(env.DB);
  const eligible = ids.length;
  let skipped = 0;
  for (let attempt = 0; attempt < MAX_DRAW_ATTEMPTS; attempt++) {
    if (ids.length === 0) {
      await tg.sendMessage(
        chatId,
        skipped > 0 ? `\u{1F6AB} ${skipped} ta ishtirokchi kanaldan chiqqani uchun chetlatildi. Boshqa faol ishtirokchi qolmadi.` : "Faol ishtirokchi yo'q."
      );
      return;
    }
    const idx = secureRandomIndex(ids.length);
    const id = ids[idx];
    ids[idx] = ids[ids.length - 1];
    ids.pop();
    const p = await getParticipant(env.DB, id);
    if (!p || p.status !== "active") continue;
    let member;
    try {
      member = await tg.isChannelMember(channelChatId(env.CHANNEL), p.tg_id);
    } catch (e) {
      console.error("draw getChatMember:", e);
      await tg.sendMessage(
        chatId,
        `\u26A0\uFE0F Telegram kanal obunasini tekshirib bo'lmadi: <code>${escapeHtml(String(e))}</code>
Bot kanalda admin ekanini tekshiring.`
      );
      return;
    }
    if (!member) {
      if (await changeStatus(env.DB, p.id, "active", "disqualified", "Telegram kanaldan chiqib ketgan")) {
        await logDraw(env.DB, p.id, adminId, eligible, "left_channel");
        skipped++;
      }
      continue;
    }
    if (!await changeStatus(env.DB, p.id, "active", "pending")) continue;
    await logDraw(env.DB, p.id, adminId, eligible, "pending");
    await tg.sendMessage(chatId, winnerCard(env, { ...p, status: "pending" }, eligible, skipped), winnerCardKeyboard(p.id));
    return;
  }
  await tg.sendMessage(
    chatId,
    `\u{1F6AB} Ketma-ket ${skipped} ta ishtirokchi kanaldan chiqib ketgan ekan, ular chetlatildi.
\xAB\u{1F3B2} G'olibni aniqlash\xBB tugmasini yana bir marta bosing.`,
    { inline_keyboard: [[{ text: "\u{1F3B2} G'olibni aniqlash", callback_data: "a:draw" }]] }
  );
}
__name(draw, "draw");
async function exportExcel(env, tg, chatId) {
  const list = await allParticipants(env.DB);
  const rows = [
    ["\u2116", "Ism", "Telefon", "Instagram", "Telegram username", "Telegram ID", "Manba", "Holat", "Izoh", "Ro'yxatdan o'tgan (Toshkent)"],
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
      tashkentTime(p.created_at)
    ])
  ];
  const date = tashkentTime((/* @__PURE__ */ new Date()).toISOString().slice(0, 19).replace("T", " ")).slice(0, 10);
  await tg.sendDocument(
    chatId,
    `ishtirokchilar_${date}.csv`,
    toExcelTsv(rows),
    `\u{1F4E5} Jami: <b>${list.length}</b> ta ishtirokchi`
  );
}
__name(exportExcel, "exportExcel");
async function showWinners(env, tg, chatId) {
  const list = await winners(env.DB);
  if (list.length === 0) {
    await tg.sendMessage(chatId, "Hali g'olib aniqlanmagan.");
    return;
  }
  const lines = list.map(
    (p) => `${p.status === "winner" ? "\u{1F3C6}" : "\u23F3"} \u2116${p.id} \u2014 ${escapeHtml(p.full_name)}, ${escapeHtml(p.phone)}, <a href="https://instagram.com/${p.ig_username}">@${escapeHtml(p.ig_username)}</a>` + (p.status === "pending" ? " <i>(tasdiqlanmagan)</i>" : "")
  );
  await tg.sendMessage(chatId, `\u{1F3C6} <b>G'oliblar:</b>

${lines.join("\n")}`);
}
__name(showWinners, "showWinners");
async function handleAdminCallback(env, tg, cq) {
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
        }
      }
      return;
    case "toggle": {
      const open = await isRegistrationOpen(env.DB);
      await setRegistrationOpen(env.DB, !open);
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
      const p = await getParticipant(env.DB, id);
      if (!p || !await changeStatus(env.DB, id, "pending", "winner")) {
        await tg.answerCallback(cq.id, "Bu ishtirokchi allaqachon ko'rib chiqilgan", true);
        return;
      }
      await logDraw(env.DB, id, cq.from.id, 0, "confirmed");
      await tg.answerCallback(cq.id, "G'olib tasdiqlandi!");
      if (messageId) {
        await tg.editMessageText(
          chatId,
          messageId,
          winnerCard(env, p, null, 0).split("\n\n\u2705 Telegram")[0] + "\n\n\u{1F3C6} <b>G'OLIB TASDIQLANDI</b>"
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
        notified ? `\u2705 G'olibga bot orqali tabrik xabari yuborildi. Telefon: <b>${escapeHtml(p.phone)}</b>` : `\u26A0\uFE0F G'olibga xabar yuborib bo'lmadi (botni bloklagan bo'lishi mumkin). Telefon orqali bog'laning: <b>${escapeHtml(p.phone)}</b>`
      );
      return;
    }
    case "no": {
      const id = Number(arg);
      const p = await getParticipant(env.DB, id);
      if (!p || !await changeStatus(env.DB, id, "pending", "disqualified", "Instagram sharti bajarilmagan")) {
        await tg.answerCallback(cq.id, "Bu ishtirokchi allaqachon ko'rib chiqilgan", true);
        return;
      }
      await logDraw(env.DB, id, cq.from.id, 0, "rejected_instagram");
      await tg.answerCallback(cq.id, "Chetlatildi, yangi g'olib aniqlanmoqda...");
      if (messageId) {
        await tg.editMessageText(
          chatId,
          messageId,
          winnerCard(env, p, null, 0).split("\n\n\u2705 Telegram")[0] + "\n\n\u274C <b>Chetlatildi: Instagram sharti bajarilmagan</b>"
        );
      }
      await draw(env, tg, cq.from.id, chatId);
      return;
    }
    default:
      await tg.answerCallback(cq.id);
  }
}
__name(handleAdminCallback, "handleAdminCallback");

// src/telegram.ts
var TelegramError = class extends Error {
  constructor(method, description, code) {
    super(`${method}: ${description}`);
    this.method = method;
    this.description = description;
    this.code = code;
  }
  method;
  description;
  code;
  static {
    __name(this, "TelegramError");
  }
};
var Telegram = class {
  static {
    __name(this, "Telegram");
  }
  base;
  constructor(env) {
    this.base = `${(env.TELEGRAM_API || "https://api.telegram.org").replace(/\/$/, "")}/bot${env.BOT_TOKEN}`;
  }
  async call(method, payload = {}) {
    const init = payload instanceof FormData ? { method: "POST", body: payload } : { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) };
    const res = await fetch(`${this.base}/${method}`, init);
    const data = await res.json().catch(() => ({ ok: false, description: `HTTP ${res.status}` }));
    if (!data.ok) throw new TelegramError(method, data.description ?? "unknown error", data.error_code);
    return data.result;
  }
  sendMessage(chatId, text, replyMarkup, extra = {}) {
    return this.call("sendMessage", {
      chat_id: chatId,
      text,
      parse_mode: "HTML",
      link_preview_options: { is_disabled: true },
      ...replyMarkup ? { reply_markup: replyMarkup } : {},
      ...extra
    });
  }
  editMessageText(chatId, messageId, text, replyMarkup) {
    return this.call("editMessageText", {
      chat_id: chatId,
      message_id: messageId,
      text,
      parse_mode: "HTML",
      link_preview_options: { is_disabled: true },
      ...replyMarkup ? { reply_markup: replyMarkup } : {}
    });
  }
  answerCallback(id, text, showAlert = false) {
    return this.call("answerCallbackQuery", { callback_query_id: id, text, show_alert: showAlert });
  }
  async sendDocument(chatId, filename, content, caption) {
    const form = new FormData();
    form.append("chat_id", String(chatId));
    if (caption) {
      form.append("caption", caption);
      form.append("parse_mode", "HTML");
    }
    form.append("document", new Blob([content]), filename);
    return this.call("sendDocument", form);
  }
  /** Foydalanuvchi kanalda a'zomi? Bot kanalda admin bo'lishi shart. */
  async isChannelMember(channel, userId) {
    const member = await this.call("getChatMember", {
      chat_id: channel,
      user_id: userId
    });
    if (["creator", "administrator", "member"].includes(member.status)) return true;
    return member.status === "restricted" && member.is_member === true;
  }
};

// src/user.ts
var REMOVE_KEYBOARD = { remove_keyboard: true };
function welcomeKeyboard(env) {
  return {
    inline_keyboard: [
      [{ text: `\u{1F4F8} Instagram: @${env.INSTAGRAM_1}`, url: `https://instagram.com/${env.INSTAGRAM_1}` }],
      [{ text: `\u{1F4F8} Instagram: @${env.INSTAGRAM_2}`, url: `https://instagram.com/${env.INSTAGRAM_2}` }],
      [{ text: "\u{1F4E2} Telegram kanal", url: channelUrl(env.CHANNEL, env.CHANNEL_URL) }],
      [{ text: T.subscribeButton, callback_data: "sub" }]
    ]
  };
}
__name(welcomeKeyboard, "welcomeKeyboard");
async function sendWelcome(env, tg, chatId) {
  await tg.sendMessage(chatId, T.welcome(env.INSTAGRAM_1, env.INSTAGRAM_2), welcomeKeyboard(env));
}
__name(sendWelcome, "sendWelcome");
async function handleStart(env, tg, msg, payload) {
  const user = msg.from;
  const existing = await getParticipantByTg(env.DB, user.id);
  if (existing) {
    await tg.sendMessage(msg.chat.id, T.alreadyRegistered(existing.id, existing.ig_username), REMOVE_KEYBOARD);
    return;
  }
  if (!await isRegistrationOpen(env.DB)) {
    await tg.sendMessage(msg.chat.id, T.registrationClosed, REMOVE_KEYBOARD);
    return;
  }
  const prev = await getState(env.DB, user.id);
  const source = payload ? parseSource(payload) : prev?.data.source ?? "direct";
  await setState(env.DB, user.id, { state: "subscribe", data: { source } });
  await sendWelcome(env, tg, msg.chat.id);
}
__name(handleStart, "handleStart");
async function handleUserMessage(env, tg, msg) {
  const user = msg.from;
  const chatId = msg.chat.id;
  const state = await getState(env.DB, user.id);
  if (!state) {
    const existing = await getParticipantByTg(env.DB, user.id);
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
      await setState(env.DB, user.id, { state: "phone", data: { ...state.data, name } });
      await tg.sendMessage(chatId, T.askPhone, {
        keyboard: [[{ text: T.phoneButton, request_contact: true }]],
        resize_keyboard: true,
        one_time_keyboard: true
      });
      return;
    }
    case "phone": {
      if (!msg.contact || msg.contact.user_id !== user.id) {
        await tg.sendMessage(chatId, T.badPhone);
        return;
      }
      const phone = normalizePhone(msg.contact.phone_number);
      if (await isPhoneTaken(env.DB, phone, user.id)) {
        await tg.sendMessage(chatId, T.phoneTaken, REMOVE_KEYBOARD);
        return;
      }
      await setState(env.DB, user.id, { state: "instagram", data: { ...state.data, phone } });
      await tg.sendMessage(chatId, T.askInstagram, REMOVE_KEYBOARD);
      return;
    }
    case "instagram": {
      const ig = parseInstagramUsername(msg.text);
      if (!ig) {
        await tg.sendMessage(chatId, T.badInstagram);
        return;
      }
      if (await isInstagramTaken(env.DB, ig, user.id)) {
        await tg.sendMessage(chatId, T.instagramTaken);
        return;
      }
      await setState(env.DB, user.id, { state: "confirm", data: { ...state.data, ig } });
      await tg.sendMessage(chatId, T.confirm(state.data.name, state.data.phone, ig), {
        inline_keyboard: [
          [{ text: T.confirmYes, callback_data: "reg_yes" }],
          [{ text: T.confirmEdit, callback_data: "reg_edit" }]
        ]
      });
      return;
    }
    case "confirm":
      await tg.sendMessage(chatId, T.confirm(state.data.name, state.data.phone, state.data.ig), {
        inline_keyboard: [
          [{ text: T.confirmYes, callback_data: "reg_yes" }],
          [{ text: T.confirmEdit, callback_data: "reg_edit" }]
        ]
      });
      return;
  }
}
__name(handleUserMessage, "handleUserMessage");
async function handleUserCallback(env, tg, cq) {
  const user = cq.from;
  const chatId = cq.message?.chat.id ?? user.id;
  const state = await getState(env.DB, user.id);
  if (cq.data === "sub") {
    if (!state || state.state !== "subscribe") {
      await tg.answerCallback(cq.id);
      return;
    }
    let member;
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
    await setState(env.DB, user.id, { state: "name", data: state.data });
    await tg.sendMessage(chatId, T.askName);
    return;
  }
  if (cq.data === "reg_edit") {
    await tg.answerCallback(cq.id);
    if (!state || state.state !== "confirm") return;
    await setState(env.DB, user.id, { state: "name", data: { source: state.data.source } });
    if (cq.message) await tg.editMessageText(chatId, cq.message.message_id, "\u270F\uFE0F Qaytadan to'ldiramiz.");
    await tg.sendMessage(chatId, T.askName);
    return;
  }
  if (cq.data === "reg_yes") {
    if (!state || state.state !== "confirm") {
      await tg.answerCallback(cq.id);
      return;
    }
    if (!await isRegistrationOpen(env.DB)) {
      await tg.answerCallback(cq.id);
      await clearState(env.DB, user.id);
      await tg.sendMessage(chatId, T.registrationClosed);
      return;
    }
    try {
      if (!await tg.isChannelMember(channelChatId(env.CHANNEL), user.id)) {
        await tg.answerCallback(cq.id, T.notSubscribed, true);
        return;
      }
    } catch (e) {
      console.error("getChatMember xatosi:", e);
      await tg.answerCallback(cq.id, T.techError, true);
      return;
    }
    const { name, phone, ig, source } = state.data;
    const result = await insertParticipant(env.DB, {
      tgId: user.id,
      tgUsername: user.username,
      fullName: name,
      phone,
      ig,
      source: source ?? "direct"
    });
    await tg.answerCallback(cq.id);
    if (!result.ok) {
      if (result.reason === "tg") {
        await clearState(env.DB, user.id);
        const existing = await getParticipantByTg(env.DB, user.id);
        if (existing) await tg.sendMessage(chatId, T.alreadyRegistered(existing.id, existing.ig_username));
      } else if (result.reason === "phone") {
        await setState(env.DB, user.id, { state: "phone", data: state.data });
        await tg.sendMessage(chatId, T.phoneTaken);
      } else {
        await setState(env.DB, user.id, { state: "instagram", data: state.data });
        await tg.sendMessage(chatId, `${T.instagramTaken}

${T.askInstagram}`);
      }
      return;
    }
    await clearState(env.DB, user.id);
    if (cq.message) await tg.editMessageText(chatId, cq.message.message_id, T.confirm(name, phone, ig) + "\n\n\u2705");
    await tg.sendMessage(chatId, T.registered(result.id));
    return;
  }
  await tg.answerCallback(cq.id);
}
__name(handleUserCallback, "handleUserCallback");

// src/index.ts
async function handleUpdate(env, update) {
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
      await tg.sendMessage(msg.chat.id, T.techError).catch(() => {
      });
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
      await tg.answerCallback(cq.id, T.techError, true).catch(() => {
      });
    }
  }
}
__name(handleUpdate, "handleUpdate");
async function setup(env, origin) {
  const tg = new Telegram(env);
  const lines = [];
  const ok = /* @__PURE__ */ __name((s) => lines.push(`\u2705 ${s}`), "ok");
  const fail = /* @__PURE__ */ __name((s) => lines.push(`\u274C ${s}`), "fail");
  try {
    const me = await tg.call("getMe");
    ok(`Bot topildi: @${me.username}`);
    await tg.call("setWebhook", {
      url: `${origin}/webhook`,
      secret_token: env.WEBHOOK_SECRET,
      allowed_updates: ["message", "callback_query"],
      drop_pending_updates: false
    });
    ok(`Webhook o'rnatildi: ${origin}/webhook`);
    await tg.call("setMyCommands", { commands: [{ command: "start", description: "Tanlovda qatnashish" }] });
    ok("Bot buyruqlari o'rnatildi");
    try {
      const member = await tg.call("getChatMember", {
        chat_id: channelChatId(env.CHANNEL),
        user_id: me.id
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
__name(setup, "setup");
var index_default = {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === "POST" && url.pathname === "/webhook") {
      if (request.headers.get("X-Telegram-Bot-Api-Secret-Token") !== env.WEBHOOK_SECRET) {
        return new Response("forbidden", { status: 403 });
      }
      const update = await request.json();
      await ensureSchema(env.DB);
      await handleUpdate(env, update);
      return new Response("ok");
    }
    if (url.pathname === "/setup") {
      if (!env.WEBHOOK_SECRET || url.searchParams.get("key") !== env.WEBHOOK_SECRET) {
        return new Response("forbidden", { status: 403 });
      }
      await ensureSchema(env.DB);
      return setup(env, url.origin);
    }
    return new Response("Bot ishlayapti \u2705", { headers: { "content-type": "text/plain; charset=utf-8" } });
  }
};
export {
  index_default as default
};
//# sourceMappingURL=index.js.map
