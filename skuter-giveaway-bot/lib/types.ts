export interface Config {
  /** BotFather bergan token. */
  botToken: string;
  /** Webhook va /api/setup sahifasini himoya qiluvchi maxfiy so'z. */
  webhookSecret: string;
  /** Admin bo'lish havolasi uchun maxfiy so'z: t.me/<bot>?start=admin_<shu>. */
  adminSecret: string;
  /** Doimiy adminlar (ixtiyoriy). Qolganlari admin havolasi orqali qo'shiladi. */
  adminIds: Set<number>;
  /** Telegram kanal: "@kanal_nomi" yoki "-100..." */
  channel: string;
  channelUrl?: string;
  instagram1: string;
  instagram2: string;
  /** Faqat test uchun: Telegram API manzili. */
  telegramApi?: string;
}

// Telegram'ning bizga kerakli qismigina.
export interface TgUser {
  id: number;
  is_bot: boolean;
  first_name: string;
  last_name?: string;
  username?: string;
}

export interface TgChat {
  id: number;
  type: string;
}

export interface TgContact {
  phone_number: string;
  first_name: string;
  user_id?: number;
}

export interface TgMessage {
  message_id: number;
  from?: TgUser;
  chat: TgChat;
  text?: string;
  contact?: TgContact;
}

export interface TgCallbackQuery {
  id: string;
  from: TgUser;
  message?: TgMessage;
  data?: string;
}

export interface TgUpdate {
  update_id: number;
  message?: TgMessage;
  callback_query?: TgCallbackQuery;
}

/** Ishtirokchi (ro'yxatdan o'tganda bir marta yoziladi). */
export interface Participant {
  tg_id: number;
  tg_username: string | null;
  first_name: string;
  last_name: string | null;
  source: string;
  created_at: string; // ISO
}

/** Faqat g'olib bo'lgan yoki chetlatilgan ishtirokchilar uchun. */
export interface StatusRecord {
  status: "winner" | "disqualified";
  note: string | null;
  phone: string | null;
  ig: string | null;
  at: string;
}

/** Hozir tekshirilayotgan g'olib (bitta). */
export interface Pending {
  tg_id: number;
  step: "phone" | "ig" | "done";
  phone: string | null;
  ig: string | null;
  drawn_at: string;
}

export type InlineButton =
  | { text: string; callback_data: string }
  | { text: string; url: string };

export type InlineKeyboard = { inline_keyboard: InlineButton[][] };
