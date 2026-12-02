import type { Participant } from "./types";

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS participants (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tg_id INTEGER NOT NULL UNIQUE,
    tg_username TEXT,
    full_name TEXT NOT NULL,
    phone TEXT NOT NULL UNIQUE,
    ig_username TEXT NOT NULL UNIQUE,
    source TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'active',
    note TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  `CREATE INDEX IF NOT EXISTS idx_participants_status ON participants(status)`,
  `CREATE TABLE IF NOT EXISTS user_states (
    tg_id INTEGER PRIMARY KEY,
    state TEXT NOT NULL,
    data TEXT NOT NULL DEFAULT '{}',
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS draws (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    participant_id INTEGER NOT NULL,
    admin_id INTEGER NOT NULL,
    eligible_count INTEGER NOT NULL,
    result TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
];

let schemaReady = false;

/** Jadvallarni avtomatik yaratadi (birinchi so'rovda bir marta). */
export async function ensureSchema(db: D1Database): Promise<void> {
  if (schemaReady) return;
  await db.batch(SCHEMA.map((sql) => db.prepare(sql)));
  schemaReady = true;
}

// ---------- Ro'yxatdan o'tish holati ----------

export interface UserState {
  state: "subscribe" | "name" | "phone" | "instagram" | "confirm";
  data: { source?: string; name?: string; phone?: string; ig?: string };
}

export async function getState(db: D1Database, tgId: number): Promise<UserState | null> {
  const row = await db
    .prepare("SELECT state, data FROM user_states WHERE tg_id = ?")
    .bind(tgId)
    .first<{ state: UserState["state"]; data: string }>();
  return row ? { state: row.state, data: JSON.parse(row.data) } : null;
}

export async function setState(db: D1Database, tgId: number, state: UserState): Promise<void> {
  await db
    .prepare(
      `INSERT INTO user_states (tg_id, state, data, updated_at) VALUES (?, ?, ?, datetime('now'))
       ON CONFLICT(tg_id) DO UPDATE SET state = excluded.state, data = excluded.data, updated_at = excluded.updated_at`,
    )
    .bind(tgId, state.state, JSON.stringify(state.data))
    .run();
}

export async function clearState(db: D1Database, tgId: number): Promise<void> {
  await db.prepare("DELETE FROM user_states WHERE tg_id = ?").bind(tgId).run();
}

// ---------- Sozlamalar ----------

export async function isRegistrationOpen(db: D1Database): Promise<boolean> {
  const row = await db.prepare("SELECT value FROM settings WHERE key = 'registration_open'").first<{ value: string }>();
  return row?.value !== "0";
}

export async function setRegistrationOpen(db: D1Database, open: boolean): Promise<void> {
  await db
    .prepare(
      `INSERT INTO settings (key, value) VALUES ('registration_open', ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    )
    .bind(open ? "1" : "0")
    .run();
}

// ---------- Ishtirokchilar ----------

export function getParticipantByTg(db: D1Database, tgId: number) {
  return db.prepare("SELECT * FROM participants WHERE tg_id = ?").bind(tgId).first<Participant>();
}

export function getParticipant(db: D1Database, id: number) {
  return db.prepare("SELECT * FROM participants WHERE id = ?").bind(id).first<Participant>();
}

export async function isPhoneTaken(db: D1Database, phone: string, exceptTgId: number): Promise<boolean> {
  const row = await db
    .prepare("SELECT 1 FROM participants WHERE phone = ? AND tg_id != ?")
    .bind(phone, exceptTgId)
    .first();
  return row !== null;
}

export async function isInstagramTaken(db: D1Database, ig: string, exceptTgId: number): Promise<boolean> {
  const row = await db
    .prepare("SELECT 1 FROM participants WHERE ig_username = ? AND tg_id != ?")
    .bind(ig, exceptTgId)
    .first();
  return row !== null;
}

export type InsertResult = { ok: true; id: number } | { ok: false; reason: "tg" | "phone" | "instagram" };

export async function insertParticipant(
  db: D1Database,
  p: { tgId: number; tgUsername?: string; fullName: string; phone: string; ig: string; source: string },
): Promise<InsertResult> {
  try {
    const row = await db
      .prepare(
        `INSERT INTO participants (tg_id, tg_username, full_name, phone, ig_username, source)
         VALUES (?, ?, ?, ?, ?, ?) RETURNING id`,
      )
      .bind(p.tgId, p.tgUsername ?? null, p.fullName, p.phone, p.ig, p.source)
      .first<{ id: number }>();
    return { ok: true, id: row!.id };
  } catch (e) {
    const msg = String(e);
    if (msg.includes("participants.tg_id")) return { ok: false, reason: "tg" };
    if (msg.includes("participants.phone")) return { ok: false, reason: "phone" };
    if (msg.includes("participants.ig_username")) return { ok: false, reason: "instagram" };
    throw e;
  }
}

export async function activeParticipantIds(db: D1Database): Promise<number[]> {
  const { results } = await db.prepare("SELECT id FROM participants WHERE status = 'active'").all<{ id: number }>();
  return results.map((r) => r.id);
}

export function pendingParticipant(db: D1Database) {
  return db.prepare("SELECT * FROM participants WHERE status = 'pending' LIMIT 1").first<Participant>();
}

/** Holatni faqat kutilgan holatdan o'zgartiradi; o'zgargan bo'lsa true. */
export async function changeStatus(
  db: D1Database,
  id: number,
  from: Participant["status"],
  to: Participant["status"],
  note?: string,
): Promise<boolean> {
  const res = await db
    .prepare("UPDATE participants SET status = ?, note = COALESCE(?, note) WHERE id = ? AND status = ?")
    .bind(to, note ?? null, id, from)
    .run();
  return res.meta.changes > 0;
}

export async function logDraw(db: D1Database, participantId: number, adminId: number, eligible: number, result: string) {
  await db
    .prepare("INSERT INTO draws (participant_id, admin_id, eligible_count, result) VALUES (?, ?, ?, ?)")
    .bind(participantId, adminId, eligible, result)
    .run();
}

export async function stats(db: D1Database) {
  const [byStatus, bySource, today] = await db.batch<{ k: string; n: number }>([
    db.prepare("SELECT status AS k, COUNT(*) AS n FROM participants GROUP BY status"),
    db.prepare("SELECT source AS k, COUNT(*) AS n FROM participants GROUP BY source ORDER BY n DESC"),
    db.prepare("SELECT 'today' AS k, COUNT(*) AS n FROM participants WHERE date(created_at) = date('now')"),
  ]);
  const status: Record<string, number> = {};
  let total = 0;
  for (const r of byStatus.results) {
    status[r.k] = r.n;
    total += r.n;
  }
  return {
    total,
    status,
    sources: bySource.results,
    today: today.results[0]?.n ?? 0,
  };
}

export async function allParticipants(db: D1Database): Promise<Participant[]> {
  const { results } = await db.prepare("SELECT * FROM participants ORDER BY id").all<Participant>();
  return results;
}

export async function winners(db: D1Database): Promise<Participant[]> {
  const { results } = await db
    .prepare("SELECT * FROM participants WHERE status IN ('winner', 'pending') ORDER BY id")
    .all<Participant>();
  return results;
}
