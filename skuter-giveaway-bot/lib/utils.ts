// Instagram qoidasi: harf, raqam, nuqta va pastki chiziq; 1-30 belgi;
// nuqta bilan boshlanmaydi/tugamaydi, ketma-ket ikki nuqta bo'lmaydi.
const IG_RE = /^(?!\.)(?!.*\.\.)[a-z0-9._]{1,30}(?<!\.)$/;

// instagram.com/<shu so'zlar>/... profil emas (post, reels va h.k.)
const IG_NON_PROFILE = new Set(["p", "reel", "reels", "explore", "tv", "accounts", "direct", "about", "developer", "stories"]);

/** `@user`, `user` yoki profil havolasidan toza username qaytaradi; noto'g'ri bo'lsa null. */
export function parseInstagramUsername(text: string | undefined | null): string | null {
  if (!text) return null;
  let value = text.trim().toLowerCase();

  const linkMatch = value.match(/(?:instagram\.com|instagr\.am)\/(.*)$/);
  if (linkMatch) {
    const path = linkMatch[1].split(/[?#]/)[0];
    const segments = path.split("/").filter(Boolean);
    if (segments.length === 0) return null;
    if (segments[0] === "stories" && segments.length > 1) {
      value = segments[1];
    } else if (IG_NON_PROFILE.has(segments[0])) {
      return null;
    } else {
      value = segments[0];
    }
  }

  value = value.trim().replace(/^@+/, "").trim();
  return IG_RE.test(value) ? value : null;
}

export function normalizePhone(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  return digits ? `+${digits}` : "";
}

/** /start parametridan manba nomi (stories, reels, bio ...). */
export function parseSource(payload: string | undefined): string {
  if (payload && /^[A-Za-z0-9_-]{1,32}$/.test(payload)) return payload.toLowerCase();
  return "direct";
}

export function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export function parseAdminIds(raw: string | undefined): Set<number> {
  const ids = new Set<number>();
  for (const part of (raw ?? "").split(",")) {
    const n = Number(part.trim());
    if (part.trim() && Number.isSafeInteger(n)) ids.add(n);
  }
  return ids;
}

export function channelChatId(raw: string): string | number {
  let value = raw.trim();
  if (/^-?\d+$/.test(value)) return Number(value);
  value = value.replace(/^https?:\/\/t\.me\//, "");
  return value.startsWith("@") ? value : `@${value}`;
}

export function channelUrl(channel: string, explicitUrl?: string): string {
  if (explicitUrl?.trim()) return explicitUrl.trim();
  const id = channelChatId(channel);
  return typeof id === "string" ? `https://t.me/${id.slice(1)}` : "https://t.me/";
}

/** Kriptografik xavfsiz, teng taqsimlangan random indeks [0, n). */
export function secureRandomIndex(n: number): number {
  if (!Number.isInteger(n) || n <= 0) throw new Error("n musbat butun son bo'lishi kerak");
  const limit = Math.floor(0x1_0000_0000 / n) * n; // modulo bias'siz
  const buf = new Uint32Array(1);
  for (;;) {
    crypto.getRandomValues(buf);
    if (buf[0] < limit) return buf[0] % n;
  }
}

/** Excel istalgan tilli sozlamada to'g'ri ochadigan jadval: UTF-16LE + BOM, tab bilan ajratilgan. */
export function toExcelTsv(rows: (string | number | null)[][]): Uint8Array {
  const clean = (v: string | number | null) => String(v ?? "").replace(/[\t\r\n]+/g, " ");
  const text = rows.map((r) => r.map(clean).join("\t")).join("\r\n");
  const out = new Uint8Array(2 + text.length * 2);
  out[0] = 0xff;
  out[1] = 0xfe;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    out[2 + i * 2] = code & 0xff;
    out[3 + i * 2] = code >> 8;
  }
  return out;
}
