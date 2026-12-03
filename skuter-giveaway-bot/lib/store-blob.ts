import { BlobClient } from "./blob-client";
import type { Store } from "./store";
import type { Participant, Pending, StatusRecord } from "./types";

/**
 * Vercel Blob (private) asosidagi ombor.
 *
 * Tuzilishi:
 *   p/<tg_id>.json   — ishtirokchi (bir marta yoziladi, qayta yozilmaydi)
 *   s/<tg_id>.json   — g'olib / chetlatilgan holati
 *   cfg/pending.json — hozir tekshirilayotgan g'olib
 *   cfg/closed       — bor bo'lsa, ro'yxatdan o'tish yopiq
 *   cfg/admins.json  — adminlar ro'yxati
 *
 * Har bir yangi ishtirokchi uchun faqat 1 ta yozish amali bajariladi.
 */
export class BlobStore implements Store {
  private blob: BlobClient;

  constructor(token = process.env.BLOB_READ_WRITE_TOKEN ?? "") {
    this.blob = new BlobClient(token);
  }

  private async readJson<T>(pathname: string): Promise<T | null> {
    const text = await this.blob.getText(pathname);
    return text === null ? null : (JSON.parse(text) as T);
  }

  private writeJson(pathname: string, data: unknown) {
    return this.blob.put(pathname, JSON.stringify(data), { allowOverwrite: true });
  }

  async addParticipant(p: Participant) {
    const path = `p/${p.tg_id}.json`;
    try {
      await this.blob.put(path, JSON.stringify(p), { allowOverwrite: false });
      return true;
    } catch (e) {
      // Qayta yozish taqiqlangan: fayl bor bo'lsa — odam allaqachon ro'yxatda.
      if (await this.blob.exists(path)) return false;
      throw e;
    }
  }

  getParticipant(tgId: number) {
    return this.readJson<Participant>(`p/${tgId}.json`);
  }

  async listParticipants() {
    const items = await this.blob.listAll("p/");
    return items
      .map((b) => ({ tgId: Number(b.pathname.slice(2, -5)), createdAt: new Date(b.uploadedAt).toISOString() }))
      .filter((x) => Number.isSafeInteger(x.tgId));
  }

  async getStatuses() {
    const items = await this.blob.listAll("s/");
    const map = new Map<number, StatusRecord>();
    await Promise.all(
      items.map(async (b) => {
        const rec = await this.readJson<StatusRecord>(b.pathname);
        if (rec) map.set(Number(b.pathname.slice(2, -5)), rec);
      }),
    );
    return map;
  }

  setStatus(tgId: number, s: StatusRecord) {
    return this.writeJson(`s/${tgId}.json`, s);
  }

  getPending() {
    return this.readJson<Pending>("cfg/pending.json");
  }

  async setPending(p: Pending | null) {
    if (p) await this.writeJson("cfg/pending.json", p);
    else await this.blob.del("cfg/pending.json");
  }

  isClosed() {
    return this.blob.exists("cfg/closed");
  }

  async setClosed(closed: boolean) {
    if (closed) await this.writeJson("cfg/closed", { closed: true });
    else await this.blob.del("cfg/closed");
  }

  async getAdmins() {
    return (await this.readJson<number[]>("cfg/admins.json")) ?? [];
  }

  async addAdmin(tgId: number) {
    const admins = await this.getAdmins();
    if (!admins.includes(tgId)) await this.writeJson("cfg/admins.json", [...admins, tgId]);
  }
}
