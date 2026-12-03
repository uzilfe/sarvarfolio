/**
 * Vercel Blob uchun kichik mijoz (rasmiy @vercel/blob SDK bilan bir xil so'rovlarni yuboradi,
 * lekin 1.3 MB o'rniga bir necha KB). Faqat private store va bizga kerakli amallar.
 */

const API_URL = "https://vercel.com/api/blob";
const API_VERSION = "13";

export class BlobApiError extends Error {
  constructor(public code: string, message: string, public status: number) {
    super(`Blob ${code}: ${message}`);
  }
}

export interface BlobListItem {
  pathname: string;
  uploadedAt: string;
}

export class BlobClient {
  private storeId: string;

  constructor(private token: string) {
    // Token ko'rinishi: vercel_blob_rw_<storeId>_<secret>
    this.storeId = token.split("_")[3] ?? "";
    if (!this.storeId) throw new Error("BLOB_READ_WRITE_TOKEN noto'g'ri");
  }

  private async api<T>(path: string, init: RequestInit = {}): Promise<T> {
    let lastError: unknown;
    for (let attempt = 0; attempt < 3; attempt++) {
      const res = await fetch(`${API_URL}${path}`, {
        ...init,
        headers: {
          authorization: `Bearer ${this.token}`,
          "x-api-version": API_VERSION,
          "x-vercel-blob-store-id": this.storeId,
          ...(init.headers as Record<string, string>),
        },
      });
      if (res.ok) return (await res.json()) as T;
      const data = (await res.json().catch(() => ({}))) as { error?: { code?: string; message?: string } };
      const err = new BlobApiError(data.error?.code ?? "unknown_error", data.error?.message ?? `HTTP ${res.status}`, res.status);
      // Faqat vaqtinchalik xatolarda qayta urinamiz.
      if (res.status < 500 && err.code !== "rate_limited") throw err;
      lastError = err;
      await new Promise((r) => setTimeout(r, 300 * (attempt + 1)));
    }
    throw lastError;
  }

  /** Fayl yozadi. allowOverwrite=false bo'lsa va fayl bor bo'lsa — xato. */
  async put(pathname: string, body: string, opts: { allowOverwrite: boolean; contentType?: string }) {
    await this.api(`/?${new URLSearchParams({ pathname })}`, {
      method: "PUT",
      body,
      headers: {
        "x-vercel-blob-access": "private",
        "x-add-random-suffix": "0",
        "x-allow-overwrite": opts.allowOverwrite ? "1" : "0",
        "x-content-type": opts.contentType ?? "application/json",
        "x-cache-control-max-age": "60",
      },
    });
  }

  /** Fayl bormi? */
  async exists(pathname: string): Promise<boolean> {
    try {
      await this.api(`?${new URLSearchParams({ url: pathname })}`, { method: "GET" });
      return true;
    } catch (e) {
      if (e instanceof BlobApiError && (e.code === "not_found" || e.status === 404)) return false;
      throw e;
    }
  }

  /** Fayl mazmunini o'qiydi (keshsiz). Yo'q bo'lsa null. */
  async getText(pathname: string): Promise<string | null> {
    const url = `https://${this.storeId}.private.blob.vercel-storage.com/${pathname}?cache=0`;
    for (let attempt = 0; attempt < 3; attempt++) {
      const res = await fetch(url, { headers: { authorization: `Bearer ${this.token}` } });
      if (res.status === 404) return null;
      if (res.ok) return await res.text();
      if (res.status < 500) throw new BlobApiError("read_failed", `HTTP ${res.status}`, res.status);
      await new Promise((r) => setTimeout(r, 300 * (attempt + 1)));
    }
    throw new BlobApiError("read_failed", "server error", 500);
  }

  /** Prefiks bo'yicha barcha fayllar ro'yxati. */
  async listAll(prefix: string): Promise<BlobListItem[]> {
    const out: BlobListItem[] = [];
    let cursor: string | undefined;
    do {
      const params = new URLSearchParams({ prefix, limit: "1000" });
      if (cursor) params.set("cursor", cursor);
      const page = await this.api<{ blobs: BlobListItem[]; cursor?: string; hasMore: boolean }>(`?${params}`, {
        method: "GET",
      });
      for (const b of page.blobs) out.push({ pathname: b.pathname, uploadedAt: b.uploadedAt });
      cursor = page.hasMore ? page.cursor : undefined;
    } while (cursor);
    return out;
  }

  async del(pathname: string) {
    await this.api("/delete", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ urls: [pathname] }),
    });
  }
}
