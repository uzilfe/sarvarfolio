# 🛵 Skuter tanlovi — Telegram bot

Instagram'dagi tanlov ishtirokchilarini ro'yxatdan o'tkazadigan va g'olibni tasodifiy aniqlaydigan Telegram bot.

**Xarajat: 0 so'm.** Bot Cloudflare Workers'da ishlaydi, ma'lumotlar Cloudflare D1 bazasida saqlanadi. Bepul tarif bank kartasini talab qilmaydi va bot "uxlab qolmaydi". Limitlar kuniga 100 000 so'rov, bu bir necha ming ishtirokchi uchun ham ortig'i bilan yetadi.

## Bot nima qiladi

**Ishtirokchi uchun:**
1. Instagram'dagi havola orqali botga kiradi (`/start`).
2. Bot shartlarni ko'rsatadi: 2 ta Instagram va 1 ta Telegram kanal.
3. Telegram kanal obunasini bot **avtomatik tekshiradi**.
4. Ism, telefon (faqat "Raqamni yuborish" tugmasi orqali) va Instagram username kiritiladi.
5. Ishtirokchi ishtirok raqamini oladi, masalan `№125`.

Himoyalar:
- Bitta Telegram akkaunt, bitta telefon va bitta Instagram username faqat bir marta ro'yxatdan o'tadi.
- Birovning kontaktini yuborib bo'lmaydi.
- Instagram username formati tekshiriladi. `@user`, `user` va profil havolasi qabul qilinadi.

**Admin uchun** (`/admin` buyrug'i):
- 📊 Statistika: jami, bugun qo'shilganlar, qayerdan kelgani (stories / reels / bio).
- 📥 Barcha ishtirokchilarni Excel faylga yuklab olish.
- 🎲 **G'olibni aniqlash.** Bot kriptografik random bilan g'olib tanlaydi va uning Telegram kanal obunasini qayta tekshiradi. Kanaldan chiqib ketganlar avtomatik chetlatiladi.
- Admin g'olibning Instagram obunasini qo'lda tekshiradi, keyin **«Tasdiqlash»** yoki **«Qayta aniqlash»** tugmasini bosadi.
- Tasdiqlanganda g'olibga bot orqali tabrik xabari boradi.
- 🔴/🟢 Ro'yxatdan o'tishni yopish yoki ochish.

> Instagram obunasini avtomatik tekshirishning qonuniy va ishonchli yo'li yo'q, shuning uchun faqat g'olib qo'lda tekshiriladi. Bu 1 daqiqalik ish: sahifangiz → **Followers** → qidiruvga username yozasiz.

---

## O'rnatish (taxminan 15 daqiqa, kompyuter yoki telefon brauzeri yetarli)

### 1. Bot yaratish
1. Telegram'da [@BotFather](https://t.me/BotFather) ga kiring → `/newbot` → nom va username bering.
2. BotFather bergan **tokenni** saqlab qo'ying (`123456:ABC...` ko'rinishida).

### 2. Botni kanalga admin qilish
Telegram kanalingiz → Sozlamalar → Administratorlar → botingizni qo'shing. Hech qanday maxsus huquq berish shart emas, oddiy admin bo'lishi yetarli. **Bu majburiy:** busiz bot obunani tekshira olmaydi.

### 3. Telegram ID'ingizni bilish
[@userinfobot](https://t.me/userinfobot) ga `/start` yozing. U bergan raqam sizning ID'ingiz. Har bir admin uchun shu ishni qiling.

### 4. Cloudflare akkaunt
[dash.cloudflare.com](https://dash.cloudflare.com/sign-up) da bepul ro'yxatdan o'ting (faqat email kerak).

### 5. Ma'lumotlar bazasi (D1)
1. Chap menyu → **Storage & Databases → D1 SQL Database → Create**.
2. Nomi: `skuter-giveaway` → **Create**.

Jadvallarni yaratish shart emas, bot ularni o'zi yaratadi.

### 6. Worker (botning o'zi)
1. Chap menyu → **Workers & Pages → Create → Start with Hello World** → nom bering (masalan `skuter-bot`) → **Deploy**.
2. **Edit code** tugmasini bosing. Ichidagi hamma kodni o'chiring va shu repozitoriydagi [`dist/index.js`](dist/index.js) faylining **to'liq** mazmunini joylashtiring → **Deploy**.

### 7. Bazani ulash
Worker sahifasi → **Settings → Bindings → Add → D1 database**:
- Variable name: `DB` (aynan shunday, katta harflarda)
- D1 database: `skuter-giveaway`

→ **Add Binding** (yoki Deploy).

### 8. Sozlamalar (Variables)
Worker → **Settings → Variables and Secrets → Add**:

| Nomi | Turi | Qiymati (misol) |
|---|---|---|
| `BOT_TOKEN` | **Secret** | BotFather bergan token |
| `WEBHOOK_SECRET` | **Secret** | O'zingiz o'ylab topgan uzun so'z, masalan `skuter2026_Xk92mQpL7` (faqat harf, raqam, `_`, `-`) |
| `ADMIN_IDS` | Text | `123456789` (bir nechta bo'lsa vergul bilan: `123,456`) |
| `CHANNEL` | Text | `@kanalingiz_nomi` |
| `INSTAGRAM_1` | Text | `birinchi_akkaunt` (@ belgisiz) |
| `INSTAGRAM_2` | Text | `ikkinchi_akkaunt` (@ belgisiz) |

→ **Deploy**.

> Kanalingiz yopiq (private) bo'lsa: `CHANNEL` ga kanal ID'sini yozing (`-100...`), qo'shimcha ravishda `CHANNEL_URL` ga taklif havolasini (`https://t.me/+...`) qo'shing.

### 9. Ishga tushirish
Brauzerda oching (worker manzili Worker sahifasining tepasida ko'rsatilgan):

```
https://skuter-bot.<sizning-subdomen>.workers.dev/setup?key=<WEBHOOK_SECRET>
```

Hamma qatorda ✅ chiqsa, bot tayyor. ❌ chiqsa, yonidagi yozuvda nima qilish kerakligi ko'rsatiladi.

### 10. Instagram uchun havolalar
Har joyga alohida havola qo'ying, shunda statistikada qaysi biri yaxshi ishlaganini ko'rasiz:

| Qayerga | Havola |
|---|---|
| Stories | `https://t.me/BOT_USERNAME?start=stories` |
| Reels | `https://t.me/BOT_USERNAME?start=reels` |
| Bio | `https://t.me/BOT_USERNAME?start=bio` |
| 2-akkaunt stories | `https://t.me/BOT_USERNAME?start=ig2_stories` |

`start=` dan keyin istalgan nom yozsa bo'ladi: lotin harflari, raqam, `_`, `-`, ko'pi bilan 32 belgi.

---

## Tanlov kuni: g'olibni aniqlash

1. Botga `/admin` yozing → **🔴 Ro'yxatdan o'tishni yopish**.
2. Xohlasangiz **📥 Excel** orqali ro'yxatni saqlab oling.
3. **🎲 G'olibni aniqlash** tugmasini bosing. Ekranni yozib olish yoki jonli efir tavsiya qilinadi, bu shaffoflik uchun yaxshi.
4. Bot g'olib kartasini ko'rsatadi: raqami, ismi, telefoni, Instagram'i. Telegram kanal obunasi allaqachon tekshirilgan bo'ladi.
5. Instagram'da ikkala sahifangizda tekshiring: **Followers** → qidiruvga g'olibning username'ini yozing.
   - Ikkalasida ham bor bo'lsa → **✅ Tasdiqlash**. G'olibga tabrik xabari boradi.
   - Bo'lmasa → **❌ Qayta aniqlash**. Bot keyingi g'olibni avtomatik tanlaydi.

Tanlov shartlariga quyidagi qoidani yozib qo'yishni tavsiya qilaman: *"G'olib aniqlanganda barcha obunalar tekshiriladi. Shart bajarilmagan bo'lsa, g'olib qayta aniqlanadi."*

---

## Matnlarni o'zgartirish

Bot matnlari [`src/texts.ts`](src/texts.ts) faylida. O'zgartirgandan keyin `npm run build` buyrug'i `dist/index.js` ni qayta yaratadi. Uni Cloudflare'dagi **Edit code** ga qayta joylashtirasiz.

## Dasturchilar uchun

```bash
npm install
npm run typecheck
npm test          # unit + end-to-end test (soxta Telegram API va lokal D1 bilan)
npm run build     # dist/index.js
npx wrangler deploy   # CLI orqali deploy (wrangler.toml'dagi database_id va vars'ni to'ldiring)
```

Tuzilishi:
- `src/index.ts` — webhook va `/setup` sahifasi.
- `src/user.ts` — ro'yxatdan o'tish jarayoni.
- `src/admin.ts` — admin panel, g'olibni aniqlash, Excel.
- `src/db.ts` — D1 bazasi (jadvallar avtomatik yaratiladi).
- `src/telegram.ts` — Telegram Bot API.
- `src/texts.ts` — bot matnlari.
