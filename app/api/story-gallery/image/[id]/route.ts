import { readFile } from "node:fs/promises";
import path from "node:path";
import { getUploadsDir } from "../../../../../storage/paths";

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
  try {
    const filePath = path.join(getUploadsDir(), "story-gallery", id);
    const bytes = await readFile(filePath);
    const ext = id.split(".").pop() || "jpg";
    return new Response(bytes, {
      status: 200,
      headers: {
        "content-type": mimeForExt(ext),
        "cache-control": "public, max-age=31536000, immutable",
      },
    });
  } catch {
    return new Response("Not Found", { status: 404 });
  }
}
