// End-to-end test: soxta Telegram API + lokal `wrangler dev` (lokal D1).
// Ishga tushirish: npm run test:e2e
import http from "node:http";
import { spawn } from "node:child_process";
import assert from "node:assert/strict";

const MOCK_PORT = 9911, WORKER_PORT = 8799, SECRET = "test-secret", ADMIN = 1;
const calls = [];
const leftChannel = new Set(); // kanaldan chiqqan userlar

const mock = http.createServer(async (req, res) => {
  let body = "";
  for await (const c of req) body += c;
  const method = req.url.split("/").pop();
  let payload = {};
  try { payload = JSON.parse(body); } catch { payload = { raw: body.length }; }
  calls.push({ method, payload });
  let result = true;
  if (method === "getMe") result = { id: 999, username: "test_bot" };
  if (method === "getChatMember") {
    const uid = payload.user_id;
    result = { status: uid === 999 ? "administrator" : leftChannel.has(uid) ? "left" : "member" };
  }
  if (method === "sendMessage" || method === "sendDocument") result = { message_id: calls.length };
  res.setHeader("content-type", "application/json");
  res.end(JSON.stringify({ ok: true, result }));
}).listen(MOCK_PORT);

const worker = spawn("npx", ["wrangler", "dev", "--port", String(WORKER_PORT), "--persist-to", ".wrangler/e2e",
  "--var", `BOT_TOKEN:TEST`, "--var", `WEBHOOK_SECRET:${SECRET}`, "--var", `ADMIN_IDS:${ADMIN}`,
  "--var", `TELEGRAM_API:http://127.0.0.1:${MOCK_PORT}`], { detached: true, env: { ...process.env, NO_PROXY: "127.0.0.1,localhost", WRANGLER_SEND_METRICS: "false" } });
let log = "";
worker.stdout.on("data", (d) => (log += d));
worker.stderr.on("data", (d) => (log += d));

const base = `http://127.0.0.1:${WORKER_PORT}`;
for (let i = 0; i < 60; i++) {
  try { await fetch(base); break; } catch { await new Promise((r) => setTimeout(r, 1000)); }
}

let uid = 1000;
const send = async (update) => {
  const r = await fetch(`${base}/webhook`, { method: "POST", headers: { "X-Telegram-Bot-Api-Secret-Token": SECRET, "content-type": "application/json" }, body: JSON.stringify({ update_id: uid++, ...update }) });
  assert.equal(r.status, 200);
};
const from = (id) => ({ id, is_bot: false, first_name: "U" + id, username: "user" + id });
const msg = (id, extra) => send({ message: { message_id: uid, from: from(id), chat: { id, type: "private" }, ...extra } });
const cb = (id, data) => send({ callback_query: { id: "cq" + uid, from: from(id), data, message: { message_id: 5, chat: { id, type: "private" } } } });
const lastTo = (chat) => [...calls].reverse().find((c) => c.method === "sendMessage" && c.payload.chat_id === chat)?.payload.text ?? "";
const lastAlert = () => [...calls].reverse().find((c) => c.method === "answerCallbackQuery")?.payload.text ?? "";

async function register(id, ig, phone, source = "stories") {
  await msg(id, { text: `/start ${source}` });
  assert.match(lastTo(id), /Skuter yutib olish/);
  await cb(id, "sub");
  assert.match(lastTo(id), /Ism va familiyangizni/);
  await msg(id, { text: "Aziz Karimov" });
  assert.match(lastTo(id), /Telefon raqamingizni/);
  await msg(id, { contact: { phone_number: phone, first_name: "A", user_id: id } });
  assert.match(lastTo(id), /Instagram username/);
  await msg(id, { text: ig });
  assert.match(lastTo(id), /tekshiring/);
  await cb(id, "reg_yes");
}

try {
  // Forbidden without secret
  assert.equal((await fetch(`${base}/webhook`, { method: "POST", body: "{}" })).status, 403);

  // /setup
  const setup = await (await fetch(`${base}/setup?key=${SECRET}`)).text();
  assert.match(setup, /Webhook o'rnatildi/);
  assert.match(setup, /kanalida admin/);

  // To'liq ro'yxatdan o'tish
  await register(101, "https://www.instagram.com/Aziz.Karimov/?igsh=abc", "998901112233");
  assert.match(lastTo(101), /№1/);

  // Qayta /start → allaqachon ro'yxatda
  await msg(101, { text: "/start" });
  assert.match(lastTo(101), /allaqachon ro'yxatdan/);

  // Kanalga obuna bo'lmagan user
  leftChannel.add(102);
  await msg(102, { text: "/start reels" });
  await cb(102, "sub");
  assert.match(lastAlert(), /obuna bo'lmagansiz/);
  leftChannel.delete(102);
  await cb(102, "sub");
  await msg(102, { text: "Ali" });
  // Birovning kontakti qabul qilinmaydi
  await msg(102, { contact: { phone_number: "998900000000", first_name: "X", user_id: 555 } });
  assert.match(lastTo(102), /faqat pastdagi/);
  // Band telefon
  await msg(102, { contact: { phone_number: "+998 90 111 22 33", first_name: "A", user_id: 102 } });
  assert.match(lastTo(102), /allaqachon ro'yxatdan o'tilgan/);

  // Band instagram + noto'g'ri username
  await msg(103, { text: "/start bio" });
  await cb(103, "sub");
  await msg(103, { text: "Vali" });
  await msg(103, { contact: { phone_number: "998903334455", first_name: "V", user_id: 103 } });
  await msg(103, { text: "bad name!!" });
  assert.match(lastTo(103), /noto'g'ri/);
  await msg(103, { text: "@aziz.karimov" });
  assert.match(lastTo(103), /boshqa odam/);
  await msg(103, { text: "@vali_01" });
  await cb(103, "reg_yes");
  assert.match(lastTo(103), /№2/);

  for (let i = 0; i < 5; i++) await register(200 + i, `user_${i}`, `99899000000${i}`, i % 2 ? "reels" : "bio");

  // Ro'yxatni yopish
  await cb(ADMIN, "a:toggle");
  await msg(300, { text: "/start" });
  assert.match(lastTo(300), /yakunlangan/);

  // Admin bo'lmagan admin tugmasini bosa olmaydi
  await cb(300, "a:draw");
  assert.match(lastAlert(), /Ruxsat yo'q/);

  // Panel
  await msg(ADMIN, { text: "/admin" });
  const panel = lastTo(ADMIN);
  assert.match(panel, /Jami ishtirokchilar: <b>7<\/b>/);
  assert.match(panel, /yopiq/);

  // Export
  await cb(ADMIN, "a:export");
  assert.ok(calls.some((c) => c.method === "sendDocument"));

  // Draw: barcha faollar kanaldan chiqqan, faqat 103 qolgan
  for (const id of [101, 200, 201, 202, 203, 204]) leftChannel.add(id);
  await cb(ADMIN, "a:draw");
  const card = lastTo(ADMIN);
  assert.match(card, /№2/, card);
  // Random tartibda: 103 dan oldin tushganlar chetlatiladi (0..6 ta)
  const sk = Number(card.match(/chetlatildi: <b>(\d+)<\/b>/)?.[1] ?? 0);
  assert.ok(sk >= 0 && sk <= 6);

  // Pending turganda qayta draw → o'sha karta
  await cb(ADMIN, "a:draw");
  assert.match(lastTo(ADMIN), /№2/);

  // Rad etish → boshqa faol yo'q
  await cb(ADMIN, "a:no:2");
  assert.match(lastTo(ADMIN), /Faol ishtirokchi yo'q|qolmadi/);
  await cb(ADMIN, "a:ok:2");
  assert.match(lastAlert(), /allaqachon ko'rib chiqilgan/);

  // Yangi faol ishtirokchi → draw → tasdiqlash
  await cb(ADMIN, "a:toggle");
  await register(400, "winner_ig", "998977777777");
  await cb(ADMIN, "a:draw");
  assert.match(lastTo(ADMIN), /№8/);
  await cb(ADMIN, "a:ok:8");
  assert.match(lastTo(400), /g'olibi bo'ldingiz/);
  assert.match(lastTo(ADMIN), /tabrik xabari yuborildi/);
  await cb(ADMIN, "a:winners");
  assert.match(lastTo(ADMIN), /🏆 №8/);

  console.log(`\n✅ E2E: barcha tekshiruvlar o'tdi (${calls.length} ta Telegram so'rovi)`);
} catch (e) {
  console.error("❌ E2E XATO:", e.message, "\n--- wrangler log ---\n", log.slice(-3000));
  process.exitCode = 1;
} finally {
  try { process.kill(-worker.pid, "SIGTERM"); } catch {}
  mock.close();
  setTimeout(() => process.exit(), 500);
}
