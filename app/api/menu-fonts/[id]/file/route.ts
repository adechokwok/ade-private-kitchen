import { createHash } from "node:crypto";
import { brotliCompressSync, constants as zlibConstants, gzipSync } from "node:zlib";
import { findMenuFont, loadMenuFontFile } from "../../../../menu-fonts";
import { isMenuFontId } from "../../../../menu-fonts-shared";

export const runtime = "nodejs";

const contentTypes = { truetype: "font/ttf", opentype: "font/otf", woff: "font/woff", woff2: "font/woff2" };

type CachedFontAsset = {
  raw: Buffer;
  br?: Buffer;
  gzip?: Buffer;
  etag: string;
  contentType: string;
  compressible: boolean;
};

const fontCache = new Map<string, CachedFontAsset>();

function getCompressed(entry: CachedFontAsset, acceptEncoding: string): { body: Buffer; encoding?: "br" | "gzip" } {
  if (!entry.compressible) return { body: entry.raw };
  if (acceptEncoding.includes("br")) {
    if (!entry.br) {
      entry.br = brotliCompressSync(entry.raw, {
        params: { [zlibConstants.BROTLI_PARAM_QUALITY]: 6 },
      });
    }
    return { body: entry.br, encoding: "br" };
  }
  if (acceptEncoding.includes("gzip")) {
    if (!entry.gzip) {
      entry.gzip = gzipSync(entry.raw, { level: 6 });
    }
    return { body: entry.gzip, encoding: "gzip" };
  }
  return { body: entry.raw };
}

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isMenuFontId(id) || id === "system-serif") return new Response("Not found", { status: 404 });
  try {
    const font = await findMenuFont(id);
    if (!font?.format) return new Response("Not found", { status: 404 });

    let cached = fontCache.get(id);
    if (!cached) {
      const bytes = await loadMenuFontFile(font);
      if (!bytes) return new Response("Not found", { status: 404 });
      const raw = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes);
      const etag = `"font-${createHash("sha256").update(raw).digest("base64url").slice(0, 20)}"`;
      const compressible = font.format === "truetype" || font.format === "opentype";
      cached = { raw, etag, contentType: contentTypes[font.format], compressible };
      if (fontCache.size > 24) {
        const firstKey = fontCache.keys().next().value;
        if (firstKey) fontCache.delete(firstKey);
      }
      fontCache.set(id, cached);
    }

    const baseHeaders: Record<string, string> = {
      "content-type": cached.contentType,
      "cache-control": "public, max-age=31536000, immutable",
      etag: cached.etag,
      vary: "accept-encoding",
      "x-content-type-options": "nosniff",
    };

    if (request.headers.get("if-none-match") === cached.etag) {
      return new Response(null, { status: 304, headers: baseHeaders });
    }

    const acceptEncoding = (request.headers.get("accept-encoding") || "").toLowerCase();
    const { body, encoding } = getCompressed(cached, acceptEncoding);
    if (encoding) baseHeaders["content-encoding"] = encoding;
    baseHeaders["content-length"] = String(body.byteLength);

    return new Response(new Uint8Array(body), { headers: baseHeaders });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}
