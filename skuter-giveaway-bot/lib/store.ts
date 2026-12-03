import type { Participant, Pending, StatusRecord } from "./types";

/** Ma'lumotlar ombori. Ishlab chiqarishda Vercel Blob, testlarda xotira. */
export interface Store {
  /** Yangi ishtirokchi qo'shadi; allaqachon bo'lsa false. */
  addParticipant(p: Participant): Promise<boolean>;
  getParticipant(tgId: number): Promise<Participant | null>;
  /** Barcha ishtirokchilar ID'lari va qo'shilgan vaqti (tez, fayllarni o'qimasdan). */
  listParticipants(): Promise<{ tgId: number; createdAt: string }[]>;

  getStatuses(): Promise<Map<number, StatusRecord>>;
  setStatus(tgId: number, s: StatusRecord): Promise<void>;

  getPending(): Promise<Pending | null>;
  setPending(p: Pending | null): Promise<void>;

  isClosed(): Promise<boolean>;
  setClosed(closed: boolean): Promise<void>;

  getAdmins(): Promise<number[]>;
  addAdmin(tgId: number): Promise<void>;
}

export class MemoryStore implements Store {
  participants = new Map<number, Participant>();
  statuses = new Map<number, StatusRecord>();
  pending: Pending | null = null;
  closed = false;
  admins: number[] = [];

  async addParticipant(p: Participant) {
    if (this.participants.has(p.tg_id)) return false;
    this.participants.set(p.tg_id, { ...p });
    return true;
  }
  async getParticipant(tgId: number) {
    return this.participants.get(tgId) ?? null;
  }
  async listParticipants() {
    return [...this.participants.values()].map((p) => ({ tgId: p.tg_id, createdAt: p.created_at }));
  }
  async getStatuses() {
    return new Map(this.statuses);
  }
  async setStatus(tgId: number, s: StatusRecord) {
    this.statuses.set(tgId, s);
  }
  async getPending() {
    return this.pending;
  }
  async setPending(p: Pending | null) {
    this.pending = p;
  }
  async isClosed() {
    return this.closed;
  }
  async setClosed(closed: boolean) {
    this.closed = closed;
  }
  async getAdmins() {
    return [...this.admins];
  }
  async addAdmin(tgId: number) {
    if (!this.admins.includes(tgId)) this.admins.push(tgId);
  }
}
