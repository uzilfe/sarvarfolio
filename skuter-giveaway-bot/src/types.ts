export interface Env {
  DB: D1Database;
  /** BotFather bergan token (secret). */
  BOT_TOKEN: string;
  /** Webhook va /setup sahifasini himoya qiluvchi maxfiy so'z (secret). */
  WEBHOOK_SECRET: string;
  /** Adminlarning Telegram ID'lari, vergul bilan: "123,456". */
  ADMIN_IDS: string;
  /** Telegram kanal: "@kanal_nomi" yoki "-100..." */
  CHANNEL: string;
  /** Kanal havolasi (ixtiyoriy, CHANNEL @username bo'lsa avtomatik). */
  CHANNEL_URL?: string;
  /** Instagram akkauntlar username'lari. */
  INSTAGRAM_1: string;
  INSTAGRAM_2: string;
  /** Faqat test uchun: Telegram API manzili. */
  TELEGRAM_API?: string;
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

export interface Participant {
  /** Ishtirok kodi ham shu raqam. */
  id: number;
  tg_id: number;
  tg_username: string | null;
  first_name: string;
  last_name: string | null;
  source: string;
  status: "active" | "pending" | "winner" | "disqualified";
  /** Faqat g'olib bo'lganda so'raladi. */
  winner_phone: string | null;
  winner_ig: string | null;
  note: string | null;
  created_at: string;
}

export type InlineButton =
  | { text: string; callback_data: string }
  | { text: string; url: string };

export type InlineKeyboard = { inline_keyboard: InlineButton[][] };
