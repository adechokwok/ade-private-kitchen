import { chefApiGuard } from "../../chef-auth";
import { STANDARD_DIETARY_TAGS, refineDietaryTagsWithRecipe } from "../../dietary-tags";
import { conciseDescriptionRule, playfulSloganRule, privateKitchenCopyStyle } from "../recipe-copy-style";
import { limitGeneratedDescription } from "../recipe-description";

type IngredientType = "生鲜" | "蔬菜" | "调料" | "其他";

type RecipeDraft = {
  name: string;
  category: string;
  description: string;
  slogan: string;
  flavor: string;
  minutes: number;
  source: string;
  ingredients: Array<{ name: string; amount: number; unit: string; type: IngredientType }>;
  steps: string[];
  confidenceNotes: string[];
  difficulty: "简单" | "适中" | "进阶";
  recipeSummary: string;
  missingChecks: string[];
  substitutions: Array<{ ingredient: string; alternatives: string[]; note: string }>;
  baseServings: number;
  seasons: string[];
  occasions: string[];
  dietary: string[];
};

type ChatCompletionPayload = {
  error?: { message?: string };
  choices?: Array<{ message?: { content?: string | Array<{ type?: string; text?: string }> } }>;
};

const acceptedImageTypes = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);
const ingredientTypes = new Set<IngredientType>(["生鲜", "蔬菜", "调料", "其他"]);
const sectionPattern = /^(?:[一二三四五六七八九十]+[、.．]\s*)?(食材清单|食材|配料|用料|烹饪步骤|制作步骤|做法|步骤|小贴士|提示)[:：]?$/;

function inferCategory(text: string) {
  if (/[虾蟹鱼贝海鲜鱿鱼]/.test(text)) return "海鲜";
  if (/[汤羹粥面粉米饭]/.test(text)) return "汤羹主食";
  if (/[鸡鸭鹅猪牛羊排骨肉]/.test(text)) return "家常热炒";
  if (/[辣椒花椒豆瓣湘川麻辣]/.test(text)) return "川湘小馆";
  return "家常菜";
}

function inferIngredientType(name: string): IngredientType {
  if (/[盐糖油酱醋酒粉椒香叶八角味精蚝油生抽老抽豆豉淀粉胶]/.test(name)) return "调料";
  if (/[葱姜蒜菜笋藕萝卜番茄土豆椒菇瓜豆芽豆腐]/.test(name)) return "蔬菜";
  if (/[肉鸡鸭鹅牛羊猪虾蟹鱼蛋排骨贝]/.test(name)) return "生鲜";
  return "其他";
}

function normalizeUnit(unit: string) {
  const map: Record<string, string> = { 克: "g", 千克: "kg", 毫升: "ml", 升: "L" };
  return map[unit] || unit;
}

function parseAmountValue(raw: unknown): number {
  if (typeof raw === "number" && Number.isFinite(raw) && raw > 0) return raw;
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    const rangeMatch = trimmed.match(/^(\d+(?:\.\d+)?)\s*[-~～至]\s*(\d+(?:\.\d+)?)/);
    if (rangeMatch) {
      const avg = (Number(rangeMatch[1]) + Number(rangeMatch[2])) / 2;
      if (Number.isFinite(avg) && avg > 0) return Math.round(avg * 10) / 10;
    }
    const singleMatch = trimmed.match(/(\d+(?:\.\d+)?)/);
    if (singleMatch) {
      const parsed = Number(singleMatch[1]);
      if (Number.isFinite(parsed) && parsed > 0) return parsed;
    }
  }
  return 1;
}

function cleanStepLine(raw: string): string {
  return raw
    .trim()
    .replace(/^(?:第\s*\d+\s*步|\d+\s*[.、）)]|\d+\s+(?=[\u4e00-\u9fa5A-Za-z]))\s*/, "")
    .trim()
    .slice(0, 500);
}

/** Extract cooking steps from raw recipe text (handles numbered lines, space-separated numbers, and section headers). */
function extractStepsFromText(rawText: string): string[] {
  const normalized = rawText.replace(/\r/g, "").replace(/[ \t]+/g, " ").trim();
  const lines = normalized.split("\n").map((line) => line.trim()).filter(Boolean);
  const ingredientHeading = lines.findIndex((line) => /^(?:[一二三四五六七八九十]+[、.．]\s*)?(食材清单|食材|配料|用料)[:：]?$/.test(line));
  const stepHeading = lines.findIndex((line) => /^(?:[一二三四五六七八九十]+[、.．]\s*)?(烹饪步骤|制作步骤|做法|步骤|处理|准备|炒制|炖煮|收尾)/.test(line));

  let startIndex = 0;
  if (stepHeading >= 0) {
    startIndex = stepHeading;
  } else if (ingredientHeading >= 0) {
    const firstNumberedAfterIngredients = lines.findIndex((line, idx) => idx > ingredientHeading && /^\d+(?:[.、）)]|\s+)/.test(line));
    startIndex = firstNumberedAfterIngredients >= 0 ? firstNumberedAfterIngredients : ingredientHeading + 1;
  }

  const candidateLines = lines.slice(startIndex);
  const steps: string[] = [];
  let currentStage = "";

  for (const line of candidateLines) {
    if (/^(?:[一二三四五六七八九十]+[、.．]\s*)(烹饪步骤|制作步骤|做法|步骤)[:：]?$/.test(line)) continue;
    const stageHeading = line.match(/^(?:[一二三四五六七八九十]+[、.．]\s*)([^：:]{2,16})$/);
    if (stageHeading && !/[。！？，,]/.test(stageHeading[1])) {
      currentStage = stageHeading[1].trim();
      continue;
    }
    const isNumbered = /^\d+(?:[.、）)]|\s+[\u4e00-\u9fa5])/.test(line);
    const isLabeledAction = /^[\u4e00-\u9fa5]{2,8}[:：]\s*\S{4,}/.test(line) && !/^(类别|主料|肉臊|核心调料|其他配料|食材|配料|用料|说明)[:：]?/.test(line);
    if (isNumbered || isLabeledAction || /^【[^】]+】/.test(line)) {
      const cleaned = cleanStepLine(line);
      if (cleaned.length > 4) {
        const prefixed = currentStage && !cleaned.startsWith(currentStage) && !cleaned.startsWith(`【${currentStage}】`)
          ? `【${currentStage}】${cleaned}`
          : cleaned;
        steps.push(prefixed.slice(0, 500));
      }
    }
  }
  return steps.slice(0, 30);
}

/** Normalize steps returned by AI whether formatted as string[], object[], nested stage groups, or multiline string. */
function normalizeSteps(raw: unknown, fallbackText = ""): string[] {
  const collected: string[] = [];

  const pushText = (text: string, prefix = "") => {
    const cleaned = cleanStepLine(text);
    if (!cleaned) return;
    const combined = prefix && !cleaned.startsWith(prefix) && !cleaned.startsWith(`【${prefix}】`)
      ? `${prefix}：${cleaned}`
      : cleaned;
    collected.push(combined.slice(0, 500));
  };

  const visitEntry = (entry: unknown, parentPrefix = "") => {
    if (typeof entry === "string") {
      pushText(entry, parentPrefix);
      return;
    }
    if (!entry || typeof entry !== "object") return;
    if (Array.isArray(entry)) {
      entry.forEach((child) => visitEntry(child, parentPrefix));
      return;
    }
    const obj = entry as Record<string, unknown>;
    const titleField = [obj.stage, obj.phase, obj.section, obj.title, obj.name, obj.heading, obj.stepTitle]
      .find((value): value is string => typeof value === "string" && value.trim().length > 0)?.trim() || "";
    const effectivePrefix = titleField || parentPrefix;

    const nestedList = [obj.steps, obj.actions, obj.items, obj.substeps, obj.details, obj.list]
      .find((value) => Array.isArray(value));
    if (Array.isArray(nestedList)) {
      nestedList.forEach((child) => visitEntry(child, effectivePrefix));
      return;
    }

    const bodyField = [obj.content, obj.description, obj.detail, obj.text, obj.action, obj.instruction, obj.method, obj.step, obj.body]
      .find((value): value is string => typeof value === "string" && value.trim().length > 0)?.trim() || "";
    const tipField = [obj.tip, obj.tips, obj.note]
      .find((value): value is string => typeof value === "string" && value.trim().length > 0)?.trim() || "";

    if (bodyField) {
      const fullBody = tipField && !bodyField.includes(tipField) ? `${bodyField}（${tipField}）` : bodyField;
      pushText(fullBody, effectivePrefix);
    } else if (titleField) {
      pushText(titleField, parentPrefix);
    }
  };

  if (typeof raw === "string") {
    raw.split(/\n+/).forEach((line) => pushText(line));
  } else if (Array.isArray(raw)) {
    raw.forEach((item) => visitEntry(item));
  } else if (raw && typeof raw === "object") {
    for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
      visitEntry(value, key);
    }
  }

  const deduped = collected.filter(Boolean).slice(0, 30);
  if (deduped.length === 0 && fallbackText.trim()) {
    return extractStepsFromText(fallbackText);
  }
  return deduped;
}

function parseRecipeText(raw: string): RecipeDraft {
  const normalized = raw.replace(/\r/g, "").replace(/[ \t]+/g, " ").trim();
  const lines = normalized.split("\n").map((line) => line.trim()).filter(Boolean);
  const sourceMatch = normalized.match(/【([^】]{1,30})】/);
  const titleLine = lines.find((line) => !sectionPattern.test(line) && !/^(?:类别|主料|肉臊|核心调料|其他配料)/.test(line) && !/^\d+(?:[.、）)]|\s+)/.test(line) && line.length <= 45) || "待命名菜谱";
  const name = titleLine.replace(/【[^】]+】/g, "").replace(/^(菜名|名称)[:：]\s*/, "").trim() || "待命名菜谱";
  const ingredientHeading = lines.findIndex((line) => /^(?:[一二三四五六七八九十]+[、.．]\s*)?(食材清单|食材|配料|用料)[:：]?$/.test(line));
  const stepHeading = lines.findIndex((line) => /^(?:[一二三四五六七八九十]+[、.．]\s*)?(烹饪步骤|制作步骤|做法|步骤|处理|准备)/.test(line));
  const ingredientSource = ingredientHeading >= 0
    ? lines.slice(ingredientHeading + 1, stepHeading > ingredientHeading ? stepHeading : undefined).join("\n")
    : normalized;
  const ingredients: RecipeDraft["ingredients"] = [];
  const ingredientPattern = /([^、，,；;\n]{1,24}?)[\s:：]*(\d+(?:\.\d+)?(?:\s*[-~～]\s*\d+(?:\.\d+)?)?)\s*(kg|千克|g|克|ml|毫升|L|升|个|只|片|根|颗|粒|勺|汤匙|茶匙|碗|杯|把|块|条|斤)/gi;
  for (const match of ingredientSource.matchAll(ingredientPattern)) {
    const ingredientName = match[1]
      .replace(/^(?:食材清单|食材|配料|用料|主料|肉臊|核心调料|其他配料|辅料|调料)[:：\s]*/, "")
      .trim();
    if (!ingredientName || ingredients.some((item) => item.name === ingredientName)) continue;
    ingredients.push({
      name: ingredientName.slice(0, 40),
      amount: parseAmountValue(match[2]),
      unit: normalizeUnit(match[3]),
      type: inferIngredientType(ingredientName),
    });
  }
  const stepLines = extractStepsFromText(normalized);
  const description = lines.find((line) => line !== titleLine && !sectionPattern.test(line) && !/^\d+(?:[.、）)]|\s+)/.test(line) && line.length >= 12 && line.length <= 180) || "";
  const draftBase = {
    name,
    category: inferCategory(normalized),
    description,
    slogan: `${name}，今天就想吃这一口`.slice(0, 60),
    flavor: /麻辣|香辣|辣椒|花椒/.test(normalized) ? "香辣" : "家常风味",
    minutes: 30,
    source: sourceMatch?.[1] || "文字智能录入",
    ingredients,
    steps: stepLines,
    confidenceNotes: ["当前使用本地文字解析模式，请重点核对食材用量和烹饪时间。"],
    difficulty: "适中" as const,
    recipeSummary: "已从文字拆成可编辑菜谱，请核对用量后保存。",
    missingChecks: ["复核食材用量与单位"],
    substitutions: [],
    baseServings: 4,
    seasons: [],
    occasions: [],
    dietary: [] as string[],
  };
  return {
    ...draftBase,
    dietary: refineDietaryTagsWithRecipe([], draftBase),
  };
}

function toBase64(buffer: ArrayBuffer) {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  for (let index = 0; index < bytes.length; index += 0x8000) binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
  return btoa(binary);
}

function normalizeDraft(value: unknown, fallbackText = ""): RecipeDraft {
  const draft = (value && typeof value === "object" ? value : {}) as Partial<RecipeDraft>;
  const ingredients = Array.isArray(draft.ingredients) ? draft.ingredients.map((item) => {
    const name = typeof item?.name === "string" ? item.name.trim().slice(0, 40) : "";
    const unit = typeof item?.unit === "string" ? item.unit.trim().slice(0, 12) : "";
    const amount = parseAmountValue(item?.amount);
    const type = ingredientTypes.has(item?.type as IngredientType) ? item.type as IngredientType : inferIngredientType(name);
    return { name, amount, unit: unit || "适量", type };
  }).filter((item) => item.name && item.unit && Number.isFinite(item.amount) && item.amount > 0) : [];

  const steps = normalizeSteps(draft.steps, fallbackText);
  const name = typeof draft.name === "string" && draft.name.trim() ? draft.name.trim().slice(0, 40) : "待命名菜谱";
  const category = typeof draft.category === "string" && draft.category.trim() ? draft.category.trim().slice(0, 30) : "家常菜";
  const description = typeof draft.description === "string" ? limitGeneratedDescription(draft.description) : "";
  const flavor = typeof draft.flavor === "string" && draft.flavor.trim() ? draft.flavor.trim().slice(0, 30) : "家常风味";
  const dietary = refineDietaryTagsWithRecipe(draft.dietary, { name, category, flavor, description, ingredients, steps });

  return {
    name,
    category,
    description,
    slogan: typeof draft.slogan === "string" ? draft.slogan.trim().replace(/[“”"。]$/g, "").slice(0, 60) : "",
    flavor,
    minutes: Math.min(360, Math.max(5, Math.round(Number(draft.minutes) || 30))),
    source: typeof draft.source === "string" ? draft.source.trim().slice(0, 80) : "智能录入",
    ingredients,
    steps,
    confidenceNotes: Array.isArray(draft.confidenceNotes) ? draft.confidenceNotes.filter((note): note is string => typeof note === "string").map((note) => note.trim().slice(0, 120)).filter(Boolean).slice(0, 5) : [],
    difficulty: draft.difficulty && ["简单", "适中", "进阶"].includes(draft.difficulty) ? draft.difficulty : "适中",
    recipeSummary: typeof draft.recipeSummary === "string" ? draft.recipeSummary.trim().slice(0, 240) : "",
    missingChecks: Array.isArray(draft.missingChecks) ? draft.missingChecks.filter((item): item is string => typeof item === "string").map((item) => item.trim().slice(0, 120)).filter(Boolean).slice(0, 10) : [],
    substitutions: Array.isArray(draft.substitutions) ? draft.substitutions.map((item) => ({
      ingredient: typeof item?.ingredient === "string" ? item.ingredient.trim().slice(0, 40) : "",
      alternatives: Array.isArray(item?.alternatives) ? item.alternatives.filter((value): value is string => typeof value === "string").map((value) => value.trim().slice(0, 40)).filter(Boolean).slice(0, 5) : [],
      note: typeof item?.note === "string" ? item.note.trim().slice(0, 100) : "",
    })).filter((item) => item.ingredient && item.alternatives.length).slice(0, 12) : [],
    baseServings: Math.max(1, Math.min(20, Math.round(Number(draft.baseServings) || 4))),
    seasons: Array.isArray(draft.seasons) ? draft.seasons.filter((item): item is string => typeof item === "string").map((item) => item.trim().slice(0, 20)).filter(Boolean).slice(0, 8) : [],
    occasions: Array.isArray(draft.occasions) ? draft.occasions.filter((item): item is string => typeof item === "string").map((item) => item.trim().slice(0, 20)).filter(Boolean).slice(0, 8) : [],
    dietary,
  };
}

function parseJsonObject(raw: string) {
  const withoutFence = raw.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  try { return JSON.parse(withoutFence); } catch { /* 部分兼容接口会在 JSON 前后加说明 */ }
  const start = withoutFence.indexOf("{");
  const end = withoutFence.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("识别结果不是有效菜谱，请重新拍清楚后再试");
  return JSON.parse(withoutFence.slice(start, end + 1));
}

function chatMessageText(payload: ChatCompletionPayload) {
  const content = payload.choices?.[0]?.message?.content;
  if (typeof content === "string") return content;
  if (Array.isArray(content)) return content.map((item) => item.text || "").join("");
  return "";
}

function compatibleBaseUrl() {
  const configured = process.env.OPENAI_BASE_URL?.trim() || "https://dashscope.aliyuncs.com/compatible-mode/v1";
  const url = new URL(configured);
  if (url.protocol !== "https:" && url.protocol !== "http:") throw new Error("智能识别接口地址配置不正确");
  return configured.replace(/\/+$/, "");
}

export async function POST(request: Request) {
  const denied = chefApiGuard(request);
  if (denied) return denied;
  try {
    const form = await request.formData();
    const text = String(form.get("text") || "").trim().slice(0, 16000);
    const preferences = String(form.get("preferences") || "").trim().slice(0, 1600);
    const images = form.getAll("images").filter((value): value is File => value instanceof File && value.size > 0).slice(0, 4);
    const rotations = (() => {
      try {
        const value = JSON.parse(String(form.get("rotations") || "[]"));
        return Array.isArray(value) ? value.map((item) => [0, 90, 180, 270].includes(Number(item)) ? Number(item) : 0).slice(0, 4) : [];
      } catch { return []; }
    })();
    if (!text && images.length === 0) return Response.json({ error: "请上传菜谱截图，或粘贴菜谱文字" }, { status: 400 });

    let totalBytes = 0;
    for (const image of images) {
      if (!acceptedImageTypes.has(image.type)) return Response.json({ error: "菜谱截图仅支持 JPG、PNG、WebP 或 GIF" }, { status: 400 });
      if (image.size > 6 * 1024 * 1024) return Response.json({ error: "每张截图请控制在 6MB 以内" }, { status: 400 });
      totalBytes += image.size;
    }
    if (totalBytes > 14 * 1024 * 1024) return Response.json({ error: "截图总大小请控制在 14MB 以内" }, { status: 400 });

    const apiKey = process.env.OPENAI_API_KEY?.trim();
    const recipeModel = process.env.OPENAI_RECIPE_MODEL?.trim() || process.env.OPENAI_MODEL?.trim() || "qwen3-vl-plus";
    if (!apiKey) {
      if (text) return Response.json({ draft: parseRecipeText(text), mode: "text-fallback", model: "本地文字解析" });
      return Response.json({ error: "通义千问图片识别尚未配置。请在极空间中填写 OPENAI_API_KEY。", code: "AI_NOT_CONFIGURED" }, { status: 503 });
    }

    const orientationHint = images.length
      ? rotations.map((rotation, index) => `第 ${index + 1} 张${rotation ? `请先顺时针旋转 ${rotation}°` : "方向无需调整"}`).join("；")
      : "";
    const prompt = `你是家庭主厨的菜谱整理助手。用户提供的菜谱图片或文字可能排版零散、缺少标题、格式不规范或用量写法口语化（如“一丢丢、4-5g、适量”）。请你结合烹饪常识准确推理与整理，把同一道菜整理成可以直接填入菜谱编辑栏的完整标准菜谱，只返回一个 JSON 对象，不要使用 Markdown。

必须忠实保留原文中的所有核心食材、操作顺序、火候、时间和技巧，不得遗漏任何步骤；若原文没写菜名，请根据食材与做法准确推断出最贴切的菜名。

JSON 字段必须包含：name、category、description、slogan、flavor、minutes、source、ingredients、steps、confidenceNotes、difficulty、recipeSummary、missingChecks、substitutions、baseServings、seasons、occasions、dietary。
${conciseDescriptionRule}
${playfulSloganRule}
两项文案都必须遵守系统提供的“阿德小厨房”风格；description 不要写成做法摘要。slogan 可以使用菜名和标点，但笑点必须来自这道菜的真实信息，不能套用通用段子。
- ingredients：数组，每项必须包含 name、amount、unit、type；type 只能是“生鲜、蔬菜、调料、其他”。amount 必须是正数（范围如“4-5g”取中间值 4.5；“适量/少量/一丢丢”填 amount=1 并将原文词放到 unit）。
- steps：必须是纯字符串数组（string[]），例如 ["处理豆腐：豆腐切成1.5-2厘米见方的小块。", "高汤加0.5g盐小火煨豆腐10分钟。"]；严禁返回对象数组或嵌套分组！不要漏掉任何一步，也不要在每条开头自己加“1. ”编号。
- dietary：必须严格从以下 9 个固定标准标签中选择（数组）：${STANDARD_DIETARY_TAGS.join("、")}。
  规则：辣度三选一（不辣/微辣/香辣）；仅当食材含鱼虾蟹贝鱿鱼等水产时打“海鲜”；仅当食材含猪肉/五花肉/排骨/培根/火腿等猪制品时打“含猪肉”；仅当食材明确含“牛”或“羊”（牛肉/牛肉末/牛腩/羊肉等）时打“含牛羊”，猪肉严禁标成含牛羊；不含任何肉禽水产与荤油肉汤时才打“素食”；清蒸白灼凉拌低油菜打“低脂”；含料酒/黄酒/啤酒/红酒等打“含酒”。
- 看不清或推断的内容放到 confidenceNotes；原文没写但下厨前需确认的内容放到 missingChecks。difficulty 只能是“简单、适中、进阶”。无法判断份量时 baseServings=4。

图片方向提示：${orientationHint || "无图片"}。
${preferences ? `\n主厨习惯（仅在不违背原菜谱时参考）：\n${preferences}` : ""}
${text ? `\n用户提供的菜谱文字：\n${text}` : ""}`;
    const content: Array<Record<string, unknown>> = [{ type: "text", text: prompt }];
    for (const image of images) {
      content.push({ type: "image_url", image_url: { url: `data:${image.type};base64,${toBase64(await image.arrayBuffer())}` } });
    }

    const response = await fetch(`${compatibleBaseUrl()}/chat/completions`, {
      method: "POST",
      headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
      body: JSON.stringify({
        model: recipeModel,
        messages: [{ role: "system", content: privateKitchenCopyStyle }, { role: "user", content }],
        response_format: { type: "json_object" },
        temperature: 0.2,
        max_tokens: 8000,
        enable_thinking: false,
      }),
      signal: AbortSignal.timeout(120000),
    });
    const payload = await response.json() as ChatCompletionPayload;
    if (!response.ok) throw new Error(payload.error?.message || "通义千问菜谱识别服务暂时不可用");
    const outputText = chatMessageText(payload);
    if (!outputText) throw new Error("通义千问没有返回可用的菜谱内容");
    return Response.json({ draft: normalizeDraft(parseJsonObject(outputText), text), mode: "qwen-vision", model: recipeModel });
  } catch (error) {
    const message = error instanceof Error && error.name === "TimeoutError"
      ? "图片识别超过 2 分钟，请减少截图数量或压缩图片后重试"
      : error instanceof Error ? error.message : "菜谱识别失败，请稍后重试";
    return Response.json({ error: message }, { status: 500 });
  }
}
