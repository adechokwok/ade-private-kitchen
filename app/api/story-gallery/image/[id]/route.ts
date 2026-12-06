import { getUploads } from "../../../../../storage/uploads";

const VALID_ID = /^[a-f0-9]{16,32}\.(jpg|png|webp)$/;

function mimeForExt(ext: string): string {
  if (ext === "png") return "image/png";
  if (ext === "webp") return "image/webp";
  return "image/jpeg";
}

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  if (!VALID_ID.test(id)) {
    return new Response("Not Found", { status: 404 });
  }
  const stored = await getUploads().get(`story-gallery/${id}`);
  if (!stored) {
    return new Response("Not Found", { status: 404 });
  }
  const ext = id.split(".").pop() || "jpg";
  const headers = new Headers({
    "content-type": mimeForExt(ext),
    "cache-control": "public, max-age=31536000, immutable",
  });
  stored.writeHttpMetadata(headers);
  if (stored.httpEtag) headers.set("etag", stored.httpEtag);
  return new Response(new Uint8Array(stored.body), { status: 200, headers });
}
