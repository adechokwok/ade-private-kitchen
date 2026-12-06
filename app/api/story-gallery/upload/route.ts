import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { withDataWrite } from "../../../../storage/maintenance";
import { getUploadsDir } from "../../../../storage/paths";
import { chefApiGuard } from "../../../chef-auth";

const MAX_BYTES = 10 * 1024 * 1024;

function extForMime(mime: string): string | null {
  const normalized = mime.toLowerCase().trim();
  if (normalized === "image/jpeg" || normalized === "image/jpg") return "jpg";
  if (normalized === "image/png") return "png";
  if (normalized === "image/webp") return "webp";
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
    const ext = extForMime(file.type);
    if (!ext) {
      return Response.json({ error: "仅支持 JPG、PNG 或 WebP 格式的图片" }, { status: 400 });
    }
    if (file.size <= 0 || file.size > MAX_BYTES) {
      return Response.json({ error: "单张图片需小于 10MB" }, { status: 400 });
    }

    const bytes = Buffer.from(await file.arrayBuffer());
    const id = `${crypto.randomUUID().replaceAll("-", "")}.${ext}`;
    const dir = path.join(getUploadsDir(), "story-gallery");
    await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, id), bytes);

    return Response.json({ ok: true, id, url: `/api/story-gallery/image/${id}` }, { status: 201 });
  } catch {
    return Response.json({ error: "图片上传失败，请重试" }, { status: 400 });
  }
}

export async function POST(...args: Parameters<typeof handlePOST>) {
  return withDataWrite(() => handlePOST(...args));
}
