import { withDataWrite } from "../../../../storage/maintenance";
import { getUploads } from "../../../../storage/uploads";
import { chefApiGuard } from "../../../chef-auth";

const MAX_BYTES = 10 * 1024 * 1024;

function detectImageType(mime: string, fileName: string, bytes: Buffer): { ext: string; contentType: string } | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { ext: "jpg", contentType: "image/jpeg" };
  }
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    return { ext: "png", contentType: "image/png" };
  }
  if (bytes.length >= 12 && bytes.subarray(0, 4).toString("ascii") === "RIFF" && bytes.subarray(8, 12).toString("ascii") === "WEBP") {
    return { ext: "webp", contentType: "image/webp" };
  }
  const normalized = mime.toLowerCase().trim();
  if (normalized === "image/jpeg" || normalized === "image/jpg") return { ext: "jpg", contentType: "image/jpeg" };
  if (normalized === "image/png" || normalized === "image/x-png") return { ext: "png", contentType: "image/png" };
  if (normalized === "image/webp") return { ext: "webp", contentType: "image/webp" };
  const lowerName = fileName.toLowerCase();
  if (lowerName.endsWith(".jpg") || lowerName.endsWith(".jpeg")) return { ext: "jpg", contentType: "image/jpeg" };
  if (lowerName.endsWith(".png")) return { ext: "png", contentType: "image/png" };
  if (lowerName.endsWith(".webp")) return { ext: "webp", contentType: "image/webp" };
  return null;
}

async function handlePOST(request: Request) {
  const denied = chefApiGuard(request);
  if (denied) return denied;
  try {
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File)) {
      return Response.json({ error: "请选择要上传的图片" }, { status: 400 });
    }
    if (file.size <= 0 || file.size > MAX_BYTES) {
      return Response.json({ error: "单张图片需小于 10MB" }, { status: 400 });
    }

    const bytes = Buffer.from(await file.arrayBuffer());
    const detected = detectImageType(file.type, file.name || "", bytes);
    if (!detected) {
      return Response.json({ error: "仅支持 JPG、PNG 或 WebP 格式的图片" }, { status: 400 });
    }

    const id = `${crypto.randomUUID().replaceAll("-", "")}.${detected.ext}`;
    await getUploads().put(`story-gallery/${id}`, bytes, {
      httpMetadata: {
        contentType: detected.contentType,
        cacheControl: "public, max-age=31536000, immutable",
      },
    });

    return Response.json({ ok: true, id, url: `/api/story-gallery/image/${id}` }, { status: 201 });
  } catch (error) {
    const message = error instanceof Error && error.message ? error.message : "图片上传失败，请重试";
    return Response.json({ error: message }, { status: 400 });
  }
}

export async function POST(...args: Parameters<typeof handlePOST>) {
  return withDataWrite(() => handlePOST(...args));
}
