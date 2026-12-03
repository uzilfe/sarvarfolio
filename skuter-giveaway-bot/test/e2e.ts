// End-to-end test: butun bot + BlobStore, Telegram va Vercel Blob API'lari soxta (fetch mock).
import assert from "node:assert/strict";
import { handleUpdate, makeCtx, runSetup } from "../lib/handler";
import { BlobStore } from "../lib/store-blob";
import { code } from "../lib/texts";
import type { Config } from "../lib/types";

// ---------- Soxta Vercel Blob ----------
const blobs = new Map<string, { body: string; uploadedAt: string }>();
const blobOps = { put: 0, list: 0, head: 0, get: 0, del: 0 };
const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });

async function blobApi(url: URL, init: RequestInit): Promise<Response> {
  const h = new Headers(init.headers);
  assert.equal(h.get("authorization"), "Bearer vercel_blob_rw_teststore_secret");
  if (url.pathname.endsWith("/delete")) {
    blobOps.del++;
    for (const u of JSON.parse(String(init.body)).urls) blobs.delete(u);
    return json({});
  }
  if (init.method === "PUT") {
    blobOps.put++;
    const pathname = url.searchParams.get("pathname")!;
    if (blobs.has(pathname) && h.get("x-allow-overwrite") !== "1") {
      return json({ error: { code: "bad_request", message: "This blob already exists" } }, 400);
    }
    blobs.set(pathname, { body: String(init.body), uploadedAt: new Date().toISOString() });
    return json({ pathname });
  }
  if (url.searchParams.has("url")) {
    blobOps.head++;
    const p = url.searchParams.get("url")!;
    return blobs.has(p) ? json({ pathname: p }) : json({ error: { code: "not_found", message: "nf" } }, 404);
  }
  blobOps.list++;
  const prefix = url.searchParams.get("prefix") ?? "";
  const all = [...blobs.entries()].filter(([k]) => k.startsWith(prefix)).map(([pathname, v]) => ({ pathname, uploadedAt: v.uploadedAt }));
  const start = Number(url.searchParams.get("cursor") ?? 0);
  const limit = 3; // kichik sahifa — sahifalashni ham tekshiramiz
  const page = all.slice(start, start + limit);
  return json({ blobs: page, hasMore: start + limit < all.length, cursor: String(start + limit) });
}

// ---------- Soxta Telegram ----------
const calls: { method: string; payload: any }[] = [];
const leftChannel = new Set<number>();
const blocked = new Set<number>();

async function telegramApi(method: string, init: RequestInit): Promise<Response> {
  const payload = init.body instanceof FormData ? Object.fromEntries(init.body.entries()) : JSON.parse(String(init.body ?? "{}"));
  calls.push({ method, payload });
  let result: unknown = true;
  if (method === "getMe") result = { id: 999, username: "test_bot" };
  if (method === "getChatMember") {
    const uid = payload.user_id;
    result = { status: uid === 999 ? "administrator" : leftChannel.has(uid) ? "left" : "member" };
  }
  if (method === "getChat") result = { id: payload.chat_id, first_name: "Fresh", username: "fresh" + payload.chat_id };
  if (method === "sendMessage" && blocked.has(payload.chat_id)) {
    return json({ ok: false, error_code: 403, description: "Forbidden: bot was blocked by the user" }, 403);
  }
  if (method === "sendMessage" || method === "sendDocument") result = { message_id: calls.length };
  return json({ ok: true, result });
}

globalThis.fetch = (async (input: string | URL | Request, init: RequestInit = {}) => {
  const url = new URL(String(input instanceof Request ? input.url : input));
  if (url.hostname === "api.telegram.org") return telegramApi(url.pathname.split("/").pop()!, init);
  if (url.hostname === "vercel.com" && url.pathname.startsWith("/api/blob")) return blobApi(url, init);
  if (url.hostname === "teststore.private.blob.vercel-storage.com") {
    blobOps.get++;
    assert.equal(new Headers(init.headers).get("authorization"), "Bearer vercel_blob_rw_teststore_secret");
    const b = blobs.get(decodeURIComponent(url.pathname.slice(1)));
    return b ? new Response(b.body) : new Response("not found", { status: 404 });
  }
  throw new Error("Kutilmagan so'rov: " + url);
}) as typeof fetch;

// ---------- Yordamchilar ----------
const ADMIN = 1;
const cfg: Config = {
  botToken: "TEST",
  webhookSecret: "ws",
  adminSecret: "adm",
  adminIds: new Set(),
  channel: "@kanal",
  instagram1: "ig_one",
  instagram2: "ig_two",
};
const ctx = makeCtx(cfg, new BlobStore("vercel_blob_rw_teststore_secret"));

let uid = 1000;
const send = (u: object) => handleUpdate(ctx, { update_id: uid++, ...u });
const from = (id: number) => ({ id, is_bot: false, first_name: "U" + id, username: "user" + id });
const msg = (id: number, extra: object) =>
  send({ message: { message_id: uid, from: from(id), chat: { id, type: "private" }, ...extra } });
const cb = (id: number, data: string) =>
  send({ callback_query: { id: "cq" + uid, from: from(id), data, message: { message_id: 5, chat: { id, type: "private" } } } });
const lastTo = (chat: number) =>
  [...calls].reverse().find((c) => c.method === "sendMessage" && c.payload.chat_id === chat)?.payload.text ?? "";
const lastAlert = () => [...calls].reverse().find((c) => c.method === "answerCallbackQuery")?.payload.text ?? "";

async function register(id: number, source = "stories") {
  await msg(id, { text: `/start ${source}` });
  assert.match(lastTo(id), /Skuter yutib olish/);
  const kb = [...calls].reverse().find((c) => c.method === "sendMessage" && c.payload.chat_id === id)!.payload.reply_markup.inline_keyboard;
  await cb(id, kb[3][0].callback_data);
}

// ---------- Ssenariy ----------
// Setup: hali admin yo'q → admin havolasi ko'rsatiladi
let setup = await runSetup(ctx, "https://bot.example");
assert.ok(setup.lines.some((l) => l.includes("start=admin_adm")), setup.lines.join("\n"));

// Admin havolasi
await msg(ADMIN, { text: "/start admin_wrong" });
assert.match(lastTo(ADMIN), /noto'g'ri/);
await msg(ADMIN, { text: "/admin" });
assert.doesNotMatch(lastTo(ADMIN), /Admin panel/);
await msg(ADMIN, { text: "/start admin_adm" });
assert.match(lastTo(ADMIN), /admini bo'ldingiz/);
setup = await runSetup(ctx, "https://bot.example");
assert.ok(setup.ok, setup.lines.join("\n"));
assert.ok(calls.some((c) => c.method === "setWebhook" && c.payload.url === "https://bot.example/api/bot"));

// Tugmalar tartibi va manba
await msg(101, { text: "/start stories" });
const kb = [...calls].reverse().find((c) => c.method === "sendMessage" && c.payload.chat_id === 101)!.payload.reply_markup.inline_keyboard;
assert.match(kb[0][0].url, /instagram\.com\/ig_one/);
assert.match(kb[1][0].url, /instagram\.com\/ig_two/);
assert.match(kb[2][0].url, /t\.me\/kanal/);
assert.equal(kb[3][0].callback_data, "sub:stories");

// Tasdiqlash → darhol kod
await cb(101, "sub:stories");
assert.match(lastTo(101), new RegExp(`kodingiz: <b>${code(101)}</b>`));
assert.match(lastTo(101), /Tabriklaymiz/);
// Qayta bosish → o'sha kod, yangi yozuv yo'q
await cb(101, "sub:reels");
assert.match(lastTo(101), /allaqachon/);
assert.equal(JSON.parse(blobs.get("p/101.json")!.body).source, "stories");

// Kanalga obuna bo'lmagan
leftChannel.add(102);
await cb(102, "sub:reels");
assert.match(lastAlert(), /obuna bo'lmagansiz/);
assert.ok(!blobs.has("p/102.json"));
leftChannel.delete(102);
await cb(102, "sub:reels");
assert.ok(blobs.has("p/102.json"));

for (let i = 0; i < 5; i++) await register(200 + i, i % 2 ? "reels" : "bio");

// Ro'yxatni yopish: yangi odam kira olmaydi, eskisi kodini ko'radi
await cb(ADMIN, "a:toggle");
await cb(300, "sub:direct");
assert.match(lastTo(300), /yakunlangan/);
await cb(101, "sub:direct");
assert.match(lastTo(101), new RegExp(code(101)));

// Admin bo'lmagan admin tugmasini bosa olmaydi
await cb(300, "a:draw");
assert.match(lastAlert(), /Ruxsat yo'q/);

// Panel (sahifalangan list ham tekshiriladi: 7 ta ishtirokchi, sahifa 3 tadan)
await msg(ADMIN, { text: "/admin" });
assert.match(lastTo(ADMIN), /Jami ishtirokchilar: <b>7<\/b>/);
assert.match(lastTo(ADMIN), /yopiq/);

// Export
await cb(ADMIN, "a:export");
const doc = [...calls].reverse().find((c) => c.method === "sendDocument")!;
assert.match(doc.payload.caption, /Jami: <b>7<\/b>/);

// Qur'a: faqat 102 kanalda qolgan, boshqalar chetlatiladi
for (const id of [101, 200, 201, 202, 203, 204]) leftChannel.add(id);
await cb(ADMIN, "a:draw");
let card = lastTo(ADMIN);
assert.match(card, new RegExp(`Kod: <b>${code(102)}</b>`), card);
assert.match(card, /@fresh102/); // eng yangi username Telegram'dan
assert.match(card, /xabar yuborildi/);
assert.match(lastTo(102), /tushdi/);

// Tasdiqlanmagan turganda qayta qur'a → o'sha karta
await cb(ADMIN, "a:draw");
assert.match(lastTo(ADMIN), /hali tasdiqlanmagan/);

// Boshqa odamning yozgani g'olib oqimiga tushmaydi
await msg(203, { text: "salom" });
assert.match(lastTo(203), /\/start/);

// G'olib: birovning kontakti → rad; o'zinikini → qabul
await msg(102, { contact: { phone_number: "998900000000", first_name: "X", user_id: 555 } });
assert.match(lastTo(102), /tugmasi orqali/);
await msg(102, { contact: { phone_number: "998901112233", first_name: "A", user_id: 102 } });
assert.match(lastTo(102), /Instagram username/);
assert.match(lastTo(ADMIN), /\+998901112233/);
await msg(102, { text: "bad name!!" });
assert.match(lastTo(102), /noto'g'ri/);
await msg(102, { text: "https://www.instagram.com/Aziz.Karimov/?igsh=abc" });
assert.match(lastTo(102), /qabul qilindi/);
card = lastTo(ADMIN);
assert.match(card, /aziz\.karimov/);
assert.match(card, /Followers/);

// Rad etish → g'olibga xabar; boshqa faol yo'q
await cb(ADMIN, "a:no:102");
assert.match(lastTo(102), /Afsuski/);
assert.match(lastTo(ADMIN), /qolmadi|Faol ishtirokchi yo'q/);
await cb(ADMIN, "a:ok:102");
assert.match(lastAlert(), /allaqachon ko'rib chiqilgan/);
assert.equal(JSON.parse(blobs.get("s/102.json")!.body).ig, "aziz.karimov");

// Yangi ishtirokchi (botni bloklagan) → qur'a → ogohlantirish
await cb(ADMIN, "a:toggle");
await register(400);
blocked.add(400);
await cb(ADMIN, "a:draw");
assert.match(lastTo(ADMIN), /xabar yetib bormadi/);
await cb(ADMIN, "a:no:400");
blocked.delete(400);

// Oxirgi ishtirokchi → tasdiqlash
await register(500);
await cb(ADMIN, "a:draw");
assert.match(lastTo(ADMIN), new RegExp(`Kod: <b>${code(500)}</b>`));
await cb(ADMIN, "a:ok:500");
assert.match(lastTo(500), /g'olibi sifatida tasdiqlandingiz/);
assert.match(lastTo(ADMIN), /tabrik xabari yuborildi/);
await cb(ADMIN, "a:winners");
assert.match(lastTo(ADMIN), new RegExp(`🏆 <b>G'olib</b>[\\s\\S]*${code(500)}`));
assert.ok(!blobs.has("cfg/pending.json"));

console.log(`✅ E2E: barcha tekshiruvlar o'tdi. Telegram so'rovlari: ${calls.length}; Blob amallari:`, blobOps);
