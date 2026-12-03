// Bot matnlari. Shu yerda bemalol o'zgartirishingiz mumkin (HTML formatda).

import { escapeHtml } from "./utils";

/**
 * Qatnashish kodi Telegram ID'dan hosil bo'ladi (masalan 123456789 → "21I3V9").
 * Har bir odamda boshqacha, takrorlanmaydi va qayta bosilsa ham o'zgarmaydi.
 */
export const code = (tgId: number) => tgId.toString(36).toUpperCase();

export const T = {
  welcome: (ig1: string, ig2: string) =>
    `🛵 <b>Skuter yutib olish tanlovi!</b>\n\n` +
    `Tanlovda qatnashib, <b>skuter</b> yutib olishingiz mumkin! Buning uchun 3 ta shartni bajaring:\n\n` +
    `1️⃣ Instagram: <b>@${escapeHtml(ig1)}</b> sahifasiga obuna bo'ling\n` +
    `2️⃣ Instagram: <b>@${escapeHtml(ig2)}</b> sahifasiga obuna bo'ling\n` +
    `3️⃣ Telegram kanalimizga obuna bo'ling\n\n` +
    `Shartlarni bajargach, <b>«✅ Tasdiqlash»</b> tugmasini bosing va tanlovda qatnashish kodingizni oling.\n\n` +
    `⚠️ G'olib aniqlanganda barcha obunalar tekshiriladi. G'olib aniqlanguncha obunadan chiqmang!`,

  confirmButton: "✅ Tasdiqlash",
  notSubscribed: "❌ Siz hali Telegram kanalimizga obuna bo'lmagansiz. Obuna bo'lib, qayta bosing.",
  registered: (id: number) =>
    `🎉 <b>Tabriklaymiz, siz tanlov ishtirokchisisiz!</b>\n\n` +
    `🎟 Qatnashish kodingiz: <b>${code(id)}</b>\n\n` +
    `G'olib tasodifiy tarzda aniqlanadi. Natijalarni kanalimizda kuzatib boring.\n` +
    `⚠️ G'olib aniqlanguncha Instagram va Telegram sahifalarimizdan obunadan chiqmang!`,
  alreadyRegistered: (id: number) =>
    `Siz allaqachon tanlov ishtirokchisisiz ✅\n\n🎟 Qatnashish kodingiz: <b>${code(id)}</b>`,
  registrationClosed: "⛔ Tanlovda ro'yxatdan o'tish yakunlangan. Kanalimizni kuzatib boring!",
  pressStart: "Tanlovda qatnashish uchun /start buyrug'ini bosing.",
  techError: "⚠️ Texnik xatolik yuz berdi. Birozdan so'ng qayta urinib ko'ring.",

  // --- G'olib bilan muloqot ---
  winnerSelected: (id: number) =>
    `🎉 <b>Tabriklaymiz! Tanlovda sizning kodingiz (${code(id)}) tushdi!</b>\n\n` +
    `G'oliblikni tasdiqlash uchun shartlar bajarilganini tekshiramiz.\n\n` +
    `📱 Avval pastdagi <b>«📱 Raqamni yuborish»</b> tugmasi orqali telefon raqamingizni yuboring — siz bilan shu raqam orqali bog'lanamiz.`,
  phoneButton: "📱 Raqamni yuborish",
  badPhone: "❗ Iltimos, raqamni pastdagi <b>«📱 Raqamni yuborish»</b> tugmasi orqali yuboring.",
  askInstagram:
    "✅ Raqam qabul qilindi.\n\n📸 Endi Instagram username'ingizni yozing (obunani tekshirish uchun).\n\n" +
    "<i>Masalan: @aziz_karimov yoki profilingiz havolasi.</i>",
  badInstagram:
    "❗ Username noto'g'ri. Unda faqat lotin harflari, raqamlar, nuqta (.) va pastki chiziq (_) bo'ladi.\n" +
    "Qaytadan yozing yoki profilingiz havolasini yuboring.",
  winnerInfoReceived:
    "✅ Rahmat! Ma'lumotlaringiz qabul qilindi. Obunalarni tekshirib, tez orada siz bilan bog'lanamiz.",
  winnerConfirmed:
    "🏆 <b>Siz tanlov g'olibi sifatida tasdiqlandingiz!</b>\n\n🛵 Skuterni topshirish bo'yicha tez orada siz bilan bog'lanamiz.",
  winnerRejected:
    "😔 Afsuski, tekshiruvda tanlov shartlari to'liq bajarilmagani aniqlandi, shuning uchun g'olib qayta aniqlanadi.",
};

/** Telefon raqamini yuborish tugmasi (pastki klaviatura). */
export const PHONE_KEYBOARD = {
  keyboard: [[{ text: T.phoneButton, request_contact: true }]],
  resize_keyboard: true,
  one_time_keyboard: true,
};
