import type { Config, InlineKeyboard, TgUser } from "./types";

export class TelegramError extends Error {
  constructor(public method: string, public description: string, public code?: number) {
    super(`${method}: ${description}`);
  }
}

export class Telegram {
  private base: string;

  constructor(cfg: Config) {
    this.base = `${(cfg.telegramApi || "https://api.telegram.org").replace(/\/$/, "")}/bot${cfg.botToken}`;
  }

  async call<T = unknown>(method: string, payload: Record<string, unknown> | FormData = {}): Promise<T> {
    const init: RequestInit =
      payload instanceof FormData
        ? { method: "POST", body: payload }
        : { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) };
    const res = await fetch(`${this.base}/${method}`, init);
    const data = (await res.json().catch(() => ({ ok: false, description: `HTTP ${res.status}` }))) as {
      ok: boolean;
      result?: T;
      description?: string;
      error_code?: number;
    };
    if (!data.ok) throw new TelegramError(method, data.description ?? "unknown error", data.error_code);
    return data.result as T;
  }

  sendMessage(
    chatId: number,
    text: string,
    replyMarkup?: InlineKeyboard | Record<string, unknown>,
    extra: Record<string, unknown> = {},
  ) {
    return this.call("sendMessage", {
      chat_id: chatId,
      text,
      parse_mode: "HTML",
      link_preview_options: { is_disabled: true },
      ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
      ...extra,
    });
  }

  editMessageText(chatId: number, messageId: number, text: string, replyMarkup?: InlineKeyboard) {
    return this.call("editMessageText", {
      chat_id: chatId,
      message_id: messageId,
      text,
      parse_mode: "HTML",
      link_preview_options: { is_disabled: true },
      ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
    });
  }

  answerCallback(id: string, text?: string, showAlert = false) {
    return this.call("answerCallbackQuery", { callback_query_id: id, text, show_alert: showAlert });
  }

  async sendDocument(chatId: number, filename: string, content: Uint8Array, caption?: string) {
    const form = new FormData();
    form.append("chat_id", String(chatId));
    if (caption) {
      form.append("caption", caption);
      form.append("parse_mode", "HTML");
    }
    form.append("document", new Blob([content as Uint8Array<ArrayBuffer>]), filename);
    return this.call("sendDocument", form);
  }

  /** Foydalanuvchining hozirgi ismi va username'i (o'zgargan bo'lishi mumkin). */
  async getUser(userId: number): Promise<Partial<TgUser> | null> {
    try {
      return await this.call<Partial<TgUser>>("getChat", { chat_id: userId });
    } catch {
      return null;
    }
  }

  /** Foydalanuvchi kanalda a'zomi? Bot kanalda admin bo'lishi shart. */
  async isChannelMember(channel: string | number, userId: number): Promise<boolean> {
    const member = await this.call<{ status: string; is_member?: boolean }>("getChatMember", {
      chat_id: channel,
      user_id: userId,
    });
    if (["creator", "administrator", "member"].includes(member.status)) return true;
    return member.status === "restricted" && member.is_member === true;
  }
}
