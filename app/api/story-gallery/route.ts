import { eq } from "drizzle-orm";
import { ensureOrdersSchema, getDb } from "../../../db";
import { appSettings } from "../../../db/schema";
import { withDataWrite } from "../../../storage/maintenance";
import { chefApiGuard } from "../../chef-auth";
import { DEFAULT_STORY_GALLERY, normalizeStoryGalleryConfig, STORY_GALLERY_SETTING_KEY } from "../../story-gallery";

export async function GET() {
  await ensureOrdersSchema();
  const [row] = await getDb().select().from(appSettings).where(eq(appSettings.key, STORY_GALLERY_SETTING_KEY)).limit(1);
  if (!row?.value) {
    return Response.json({ gallery: DEFAULT_STORY_GALLERY }, { headers: { "cache-control": "no-store" } });
  }
  try {
    const parsed = JSON.parse(row.value);
    return Response.json({ gallery: normalizeStoryGalleryConfig(parsed) }, { headers: { "cache-control": "no-store" } });
  } catch {
    return Response.json({ gallery: DEFAULT_STORY_GALLERY }, { headers: { "cache-control": "no-store" } });
  }
}

async function handlePUT(request: Request) {
  const denied = chefApiGuard(request);
  if (denied) return denied;
  try {
    const payload = await request.json() as { gallery?: unknown; reset?: unknown };
    const nextConfig = payload.reset === true ? DEFAULT_STORY_GALLERY : normalizeStoryGalleryConfig(payload.gallery);
    await ensureOrdersSchema();
    const serialized = JSON.stringify(nextConfig);
    await getDb()
      .insert(appSettings)
      .values({ key: STORY_GALLERY_SETTING_KEY, value: serialized })
      .onConflictDoUpdate({ target: appSettings.key, set: { value: serialized } });
    return Response.json({ ok: true, gallery: nextConfig });
  } catch {
    return Response.json({ error: "保存首页画廊配置失败，请重试" }, { status: 400 });
  }
}

export async function PUT(...args: Parameters<typeof handlePUT>) {
  return withDataWrite(() => handlePUT(...args));
}
