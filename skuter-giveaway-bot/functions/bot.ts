import { BlobClient } from "../lib/blob-client";
import { loadConfig } from "../lib/config";
import { handleUpdate, makeCtx, runSetup } from "../lib/handler";
import { BlobStore } from "../lib/store-blob";
import type { TgUpdate } from "../lib/types";

/** Telegram webhook. */
export async function POST(request: Request): Promise<Response> {
  const cfg = loadConfig();
  if (request.headers.get("x-telegram-bot-api-secret-token") !== cfg.webhookSecret) {
    return new Response("forbidden", { status: 403 });
  }
  const update = (await request.json()) as TgUpdate;
  await handleUpdate(makeCtx(cfg, new BlobStore()), update);
  // Har doim 200: aks holda Telegram shu xabarni qayta-qayta yuboradi.
  return new Response("ok");
}

/**
 * GET /api/bot                       — holat
 * GET /api/bot?key=<WEBHOOK_SECRET>  — webhook'ni o'rnatish va sozlamalarni tekshirish
 * GET /api/bot?key=...&selftest=1    — Blob omborini sinash (bot tokenisiz ham ishlaydi)
 */
export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const key = url.searchParams.get("key");
  if (!key) return new Response("Bot ishlayapti ✅", { headers: { "content-type": "text/plain; charset=utf-8" } });
  if (key !== process.env.WEBHOOK_SECRET) return new Response("forbidden", { status: 403 });

  if (url.searchParams.get("selftest")) return Response.json(await blobSelfTest());

  const cfg = loadConfig();
  return Response.json(await runSetup(makeCtx(cfg, new BlobStore()), `https://${url.host}`));
}

async function blobSelfTest() {
  const steps: string[] = [];
  const blob = new BlobClient(process.env.BLOB_READ_WRITE_TOKEN ?? "");
  const path = `selftest/${Date.now()}.json`;
  try {
    await blob.put(path, '{"a":1}', { allowOverwrite: false });
    steps.push("put ok");
    let conflict = false;
    try {
      await blob.put(path, '{"a":2}', { allowOverwrite: false });
    } catch (e) {
      conflict = true;
      steps.push(`put again rejected: ${String(e)}`);
    }
    if (!conflict) throw new Error("ikkinchi put rad etilmadi");
    steps.push(`exists: ${await blob.exists(path)}`);
    steps.push(`exists(missing): ${await blob.exists("selftest/missing.json")}`);
    steps.push(`get: ${await blob.getText(path)}`);
    steps.push(`get(missing): ${await blob.getText("selftest/missing.json")}`);
    const list = await blob.listAll("selftest/");
    steps.push(`list: ${list.map((b) => b.pathname).join(",")}`);
    await blob.del(path);
    steps.push(`deleted, exists: ${await blob.exists(path)}`);
    return { ok: true, steps };
  } catch (e) {
    return { ok: false, steps, error: String(e) };
  }
}
