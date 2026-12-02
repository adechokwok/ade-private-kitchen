import { mkdir } from "node:fs/promises";
import path from "node:path";
import { withDataWrite } from "../../../storage/maintenance";
import { getDataDir } from "../../../storage/paths";
import { ensureMenuLibrary, getDb, getSqlite } from "../../../db";
import { customDishes } from "../../../db/schema";
import { chefApiGuard } from "../../chef-auth";
import {
  STANDARD_DIETARY_TAGS,
  inferDietaryTagsFromRecipe,
  normalizeDietaryTags,
  refineDietaryTagsWithRecipe,
  type StandardDietaryTag,
} from "../../dietary-tags";

type ChatCompletionPayload = {
  error?: { message?: string };
  choices?: Array<{ message?: { content?: string | Array<{ text?: string }> } }>;
};

type DishForTagging = {
  id: string;
  name: string;
  category: string;
  flavor: string;
  description: string;
  ingredients: Array<{ name: string; amount: number; unit: string; type: string }>;
  steps: string[];
  currentTags: string[];
};

function baseUrl() {
  const configured = process.env.OPENAI_BASE_URL?.trim() || "https://dashscope.aliyuncs.com/compatible-mode/v1";
  const url = new URL(configured);
  if (url.protocol !== "https:" && url.protocol !== "http:") throw new Error("智能接口地址配置不正确");
  return configured.replace(/\/+$/, "");
}

function messageText(payload: ChatCompletionPayload) {
  const content = payload.choices?.[0]?.message?.content;
  if (typeof content === "string") return content;
  return Array.isArray(content) ? content.map((item) => item.text || "").join("") : "";
}

function parseJsonObject(raw: string) {
  const clean = raw.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  try { return JSON.parse(clean) as Record<string, unknown>; } catch { /* fallback slice */ }
  const start = clean.indexOf("{");
  const end = clean.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("千问返回格式无法解析");
  return JSON.parse(clean.slice(start, end + 1)) as Record<string, unknown>;
}

function parseList<T>(raw: string): T[] {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed as T[] : [];
  } catch {
    return [];
  }
}

async function tagBatchWithAi(batch: DishForTagging[], apiKey: string, model: string): Promise<Map<string, StandardDietaryTag[]>> {
  const compactDishes = batch.map((dish) => ({
    id: dish.id,
    name: dish.name,
    category: dish.category,
    flavor: dish.flavor,
    ingredients: dish.ingredients.map((item) => item.name).filter(Boolean).slice(0, 20),
    description: dish.description.slice(0, 60),
  }));

  const systemPrompt = `你是“阿德小厨房”的菜品标签整理专家。你必须严格依据每道菜自己的菜名和食材列表，从以下 9 个固定标准标签中选择，严禁创造新标签、严禁附带括号解释、严禁凭空猜测或把其他菜的标签串到当前菜：
${STANDARD_DIETARY_TAGS.join("、")}

严格规则：
1. 辣度三选一（每道菜必须且只能选一个）：不辣、微辣、香辣。
2. 海鲜：只有菜名或食材中明确出现鱼、虾、蟹、贝、鱿鱼、生蚝、海参等水产海鲜主料时才打“海鲜”（仅用蚝油调味或“鱼香肉丝”不算海鲜）。
3. 含猪肉：只有菜名或食材中明确出现猪肉及猪部位/猪制品（如猪肉、五花肉、排骨、猪里脊、梅花肉、猪蹄、肥肠、猪油、腊肉、培根、火腿、香肠，或未注明牛羊鸡的普通肉末/肉丝/肉片）时才打“含猪肉”；纯牛羊/纯鸡鸭/纯海鲜/纯素菜严禁打“含猪肉”。
4. 含牛羊：只有菜名或食材中明确出现“牛”或“羊”字样的食材（如牛肉、牛腩、牛肉末、牛排、肥牛、羊肉、羊排、羊腿等）时才打“含牛羊”；猪肉/五花肉/排骨/普通肉末严禁打“含牛羊”！
5. 素食：不含任何猪/牛/羊/禽（鸡鸭鹅）/水产海鲜，也不含荤油、肉汤、蚝油时才打“素食”；不可与“海鲜”、“含猪肉”、“含牛羊”同选。
6. 低脂：清蒸、白灼、凉拌、低油蔬菜、鸡胸/低脂鱼虾等轻负担菜品打“低脂”；红烧肉、五花肉、油炸、重油重糖、肥肠、猪蹄等严禁打“低脂”。
7. 含酒：食材中明确使用料酒、黄酒、花雕、啤酒、红酒、白酒、米酒、醪糟等含酒精调料时打“含酒”。

只返回 JSON 对象：{"results":[{"id":"菜品id","tags":["不辣","含猪肉"]}]}`;

  const response = await fetch(`${baseUrl()}/chat/completions`, {
    method: "POST",
    headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
    body: JSON.stringify({
      model,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: `请逐道核对食材，严格为以下 ${compactDishes.length} 道菜打标：\n${JSON.stringify(compactDishes)}` },
      ],
      response_format: { type: "json_object" },
      temperature: 0.1,
      max_tokens: 1800,
      enable_thinking: false,
    }),
    signal: AbortSignal.timeout(45000),
  });
  const text = await response.text();
  let payload: ChatCompletionPayload;
  try {
    payload = JSON.parse(text) as ChatCompletionPayload;
  } catch {
    throw new Error(`通义千问接口返回异常（HTTP ${response.status}）`);
  }
  if (!response.ok) throw new Error(payload.error?.message || "通义千问打标接口调用失败");
  const parsed = parseJsonObject(messageText(payload));
  const results = Array.isArray(parsed.results) ? parsed.results : [];
  const map = new Map<string, StandardDietaryTag[]>();
  for (const entry of results) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
    const record = entry as { id?: unknown; tags?: unknown };
    if (typeof record.id === "string") {
      const normalized = normalizeDietaryTags(record.tags);
      if (normalized.length) map.set(record.id, normalized);
    }
  }
  return map;
}

export async function POST(request: Request) {
  const denied = chefApiGuard(request);
  if (denied) return denied;
  try {
    const payload = await request.json() as {
      action?: unknown;
      updates?: unknown;
      offset?: unknown;
      limit?: unknown;
    };
    const action = payload.action === "preview" || payload.action === "apply" ? payload.action : "";
    if (!action) return Response.json({ error: "无效的操作类型" }, { status: 400 });

    await ensureMenuLibrary();

    if (action === "preview") {
      const rows = (await getDb().select().from(customDishes)).sort((a, b) => a.id.localeCompare(b.id));
      const allDishes: DishForTagging[] = rows.map((row) => ({
        id: row.id,
        name: row.name,
        category: row.category,
        flavor: row.flavor,
        description: row.description,
        ingredients: parseList(row.ingredients),
        steps: parseList(row.steps),
        currentTags: parseList<string>(row.dietary),
      }));

      const rawOffset = typeof payload.offset === "number" && Number.isFinite(payload.offset) ? Math.max(0, Math.floor(payload.offset)) : 0;
      const hasLimit = typeof payload.limit === "number" && Number.isFinite(payload.limit) && payload.limit > 0;
      const effectiveLimit = hasLimit ? Math.min(20, Math.max(1, Math.floor(payload.limit as number))) : allDishes.length;
      const slice = allDishes.slice(rawOffset, rawOffset + effectiveLimit);
      const nextOffset = rawOffset + slice.length < allDishes.length ? rawOffset + slice.length : null;

      const apiKey = process.env.OPENAI_API_KEY?.trim() || "";
      const model = process.env.OPENAI_RECIPE_MODEL?.trim() || process.env.OPENAI_MODEL?.trim() || "qwen3-vl-plus";
      const aiResults = new Map<string, StandardDietaryTag[]>();
      let mode: "ai" | "local-fallback" = "local-fallback";
      let warning = "";

      if (apiKey && slice.length) {
        try {
          const batchSize = 10;
          for (let offset = 0; offset < slice.length; offset += batchSize) {
            const batch = slice.slice(offset, offset + batchSize);
            const batchMap = await tagBatchWithAi(batch, apiKey, model);
            batchMap.forEach((tags, id) => aiResults.set(id, tags));
          }
          mode = "ai";
        } catch (error) {
          mode = "local-fallback";
          warning = error instanceof Error ? `AI 接口暂不可用（${error.message}），已切换本地菜谱规则打标` : "AI 接口暂不可用，已切换本地菜谱规则打标";
        }
      }

      const items = slice.map((dish) => {
        const aiTags = aiResults.get(dish.id);
        const suggestedTags = aiTags
          ? refineDietaryTagsWithRecipe(aiTags, dish)
          : inferDietaryTagsFromRecipe(dish);
        const changed = JSON.stringify(dish.currentTags) !== JSON.stringify(suggestedTags);
        return {
          id: dish.id,
          name: dish.name,
          category: dish.category,
          currentTags: dish.currentTags,
          suggestedTags,
          changed,
        };
      });

      return Response.json({
        mode,
        model: mode === "ai" ? model : "local-rules",
        warning,
        standardTags: STANDARD_DIETARY_TAGS,
        total: allDishes.length,
        offset: rawOffset,
        limit: effectiveLimit,
        nextOffset,
        hasMore: nextOffset !== null,
        changedCount: items.filter((item) => item.changed).length,
        items,
      });
    }

    // action === "apply" (only writes acquire withDataWrite)
    const rawUpdates = Array.isArray(payload.updates) ? payload.updates : [];
    if (!rawUpdates.length || rawUpdates.length > 1000) {
      return Response.json({ error: "没有需要保存的标签更新" }, { status: 400 });
    }
    const sanitized: Array<{ id: string; dietary: StandardDietaryTag[] }> = [];
    for (const raw of rawUpdates) {
      if (!raw || typeof raw !== "object" || Array.isArray(raw)) continue;
      const item = raw as { id?: unknown; dietary?: unknown };
      if (typeof item.id !== "string" || !item.id.trim()) continue;
      sanitized.push({ id: item.id.trim(), dietary: normalizeDietaryTags(item.dietary) });
    }
    if (!sanitized.length) return Response.json({ error: "没有有效的菜品标签数据" }, { status: 400 });

    return await withDataWrite(async () => {
      const backupDir = path.join(getDataDir(), "import-backups");
      await mkdir(backupDir, { recursive: true });
      const backupFile = `before-tag-normalize-${new Date().toISOString().replaceAll(":", "-")}.sqlite`;
      await getSqlite().backup(path.join(backupDir, backupFile));

      const sqlite = getSqlite();
      let updated = 0;
      sqlite.transaction(() => {
        const stmt = sqlite.prepare("UPDATE custom_dishes SET dietary = ? WHERE id = ?");
        for (const item of sanitized) {
          const result = stmt.run(JSON.stringify(item.dietary), item.id);
          updated += result.changes;
        }
      })();

      return Response.json({ ok: true, updated, backupFile });
    });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "标签规范化失败，请稍后重试" }, { status: 500 });
  }
}
