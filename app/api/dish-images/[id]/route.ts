import { getUploads } from "../../../../db";
import sharp from "sharp";

const thumbnailCache = new Map<string, Buffer>();
const thumbnailCacheLimit = 96;

function thumbnailEtag(baseEtag: string) {
  return baseEtag.endsWith("\"") ? `${baseEtag.slice(0, -1)}-thumb"` : `"${baseEtag}-thumb"`;
}

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    if (!/^[a-z0-9][a-z0-9-]{0,79}$/i.test(id)) return new Response("Not found", { status: 404 });
    const url = new URL(request.url);
    const thumbnail = url.searchParams.get("size") === "thumb";
    const cacheControl = url.searchParams.has("v")
      ? "public, max-age=31536000, immutable"
      : "public, no-cache, max-age=0, must-revalidate";
    const ifNoneMatch = request.headers.get("if-none-match");
    const uploads = getUploads();

    if (ifNoneMatch) {
      const meta = await uploads.head(`dish-images/${id}`);
      if (!meta) return new Response("Not found", { status: 404 });
      if (meta.httpEtag) {
        const expectedEtag = thumbnail ? thumbnailEtag(meta.httpEtag) : meta.httpEtag;
        if (ifNoneMatch === expectedEtag) {
          const headers = new Headers();
          if (thumbnail) headers.set("content-type", "image/webp");
          else meta.writeHttpMetadata(headers);
          headers.set("etag", expectedEtag);
          headers.set("cache-control", cacheControl);
          headers.set("x-content-type-options", "nosniff");
          return new Response(null, { status: 304, headers });
        }
      }
    }

    const object = await uploads.get(`dish-images/${id}`);
    if (!object) return new Response("Not found", { status: 404 });
    if (thumbnail) {
      const etag = thumbnailEtag(object.httpEtag);
      const headers = new Headers({
        "content-type": "image/webp",
        "cache-control": cacheControl,
        "etag": etag,
        "x-content-type-options": "nosniff",
      });
      if (ifNoneMatch === etag) {
        return new Response(null, { status: 304, headers });
      }
      const cacheKey = object.httpEtag;
      let bytes = thumbnailCache.get(cacheKey);
      if (!bytes) {
        bytes = await sharp(object.body).resize({ width: 720, withoutEnlargement: true }).webp({ quality: 76, effort: 3 }).toBuffer();
        thumbnailCache.set(cacheKey, bytes);
        if (thumbnailCache.size > thumbnailCacheLimit) thumbnailCache.delete(thumbnailCache.keys().next().value || cacheKey);
      }
      return new Response(new Uint8Array(bytes), { headers });
    }
    const headers = new Headers();
    object.writeHttpMetadata(headers);
    headers.set("etag", object.httpEtag);
    headers.set("cache-control", cacheControl);
    headers.set("x-content-type-options", "nosniff");
    if (ifNoneMatch === object.httpEtag) {
      return new Response(null, { status: 304, headers });
    }
    return new Response(object.body, { headers });
  } catch {
    return new Response("Image unavailable", { status: 503 });
  }
}
