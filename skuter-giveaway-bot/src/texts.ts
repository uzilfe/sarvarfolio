// Bot matnlari. Shu yerda bemalol o'zgartirishingiz mumkin (HTML formatda).

import { escapeHtml } from "./utils";

export const T = {
  welcome: (ig1: string, ig2: string) =>
    `🛵 <b>Skuter yutib olish tanlovi!</b>\n\n` +
    `Ishtirok etish uchun 3 ta shart:\n` +
    `1️⃣ Instagram: <b>@${escapeHtml(ig1)}</b> sahifasiga obuna bo'ling\n` +
    `2️⃣ Instagram: <b>@${escapeHtml(ig2)}</b> sahifasiga obuna bo'ling\n` +
    `3️⃣ Telegram kanalimizga obuna bo'ling\n\n` +
    `⚠️ Instagram obunasi g'olib aniqlanganda tekshiriladi. Shartni bajarmagan bo'lsangiz, ` +
    `sovg'a boshqa ishtirokchiga o'tadi. G'olib aniqlanguncha obunadan chiqmang.\n\n` +
    `Obuna bo'lgach, pastdagi <b>«✅ Obuna bo'ldim»</b> tugmasini bosing.`,

  notSubscribed: "❌ Siz hali Telegram kanalimizga obuna bo'lmagansiz. Obuna bo'lib, qayta bosing.",
  subscribedOk: "✅ Telegram obunasi tasdiqlandi!",
  askName: "✍️ Ism va familiyangizni yozing:\n\n<i>Masalan: Aziz Karimov</i>",
  badName: "❗ Iltimos, ism va familiyangizni to'g'ri yozing (2–64 belgi).",
  askPhone: "📱 Telefon raqamingizni pastdagi <b>«📱 Raqamni yuborish»</b> tugmasi orqali yuboring.",
  phoneButton: "📱 Raqamni yuborish",
  badPhone: "❗ Iltimos, raqamni faqat pastdagi <b>«📱 Raqamni yuborish»</b> tugmasi orqali yuboring.",
  phoneTaken: "❗ Bu telefon raqam bilan allaqachon ro'yxatdan o'tilgan.",
  askInstagram:
    "📸 Instagram username'ingizni yozing.\n\n" +
    "<i>Masalan: @aziz_karimov yoki profilingiz havolasi.\n" +
    "Bilmasangiz: Instagram'da profilingizni oching, eng tepadagi nom — sizning username'ingiz.</i>",
  badInstagram:
    "❗ Username noto'g'ri. Unda faqat lotin harflari, raqamlar, nuqta (.) va pastki chiziq (_) bo'ladi.\n" +
    "Qaytadan yozing, masalan: <code>aziz_karimov</code>",
  instagramTaken: "❗ Bu Instagram akkaunt bilan allaqachon boshqa odam ro'yxatdan o'tgan.",
  confirm: (name: string, phone: string, ig: string) =>
    `Ma'lumotlaringizni tekshiring:\n\n` +
    `👤 Ism: <b>${escapeHtml(name)}</b>\n` +
    `📱 Telefon: <b>${escapeHtml(phone)}</b>\n` +
    `📸 Instagram: <b>@${escapeHtml(ig)}</b>\n\n` +
    `Hammasi to'g'rimi?`,
  confirmYes: "✅ Ha, to'g'ri",
  confirmEdit: "✏️ Qaytadan to'ldirish",
  registered: (id: number) =>
    `🎉 <b>Tabriklaymiz, siz ro'yxatdan o'tdingiz!</b>\n\n` +
    `🎟 Ishtirok raqamingiz: <b>№${id}</b>\n\n` +
    `G'olib tasodifiy tarzda aniqlanadi. Natijalarni kanalimizda kuzatib boring.\n` +
    `⚠️ G'olib aniqlanguncha Instagram va Telegram sahifalarimizdan obunadan chiqmang!`,
  alreadyRegistered: (id: number, ig: string) =>
    `Siz allaqachon ro'yxatdan o'tgansiz ✅\n\n🎟 Ishtirok raqamingiz: <b>№${id}</b>\n📸 Instagram: <b>@${escapeHtml(ig)}</b>`,
  registrationClosed: "⛔ Tanlovda ro'yxatdan o'tish yakunlangan. Kanalimizni kuzatib boring!",
  pressStart: "Tanlovda qatnashish uchun /start buyrug'ini bosing.",
  techError: "⚠️ Texnik xatolik yuz berdi. Birozdan so'ng qayta urinib ko'ring.",
  subscribeButton: "✅ Obuna bo'ldim",
  winnerMessage:
    "🎉🎉🎉 <b>Tabriklaymiz! Siz tanlov g'olibi bo'ldingiz!</b>\n\n" +
    "🛵 Skuterni topshirish bo'yicha tez orada siz bilan bog'lanamiz.",
};
