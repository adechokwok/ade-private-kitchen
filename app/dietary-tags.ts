export const STANDARD_DIETARY_TAGS = [
  "不辣",
  "微辣",
  "香辣",
  "海鲜",
  "含牛羊",
  "素食",
  "低脂",
  "无麸质",
  "含酒",
] as const;

export type StandardDietaryTag = (typeof STANDARD_DIETARY_TAGS)[number];

const STANDARD_SET = new Set<string>(STANDARD_DIETARY_TAGS);

const LEGACY_TAG_MAP: Record<string, StandardDietaryTag> = {
  不辣: "不辣",
  免辣: "不辣",
  无辣: "不辣",
  微辣: "微辣",
  少辣: "微辣",
  轻辣: "微辣",
  香辣: "香辣",
  麻辣: "香辣",
  重辣: "香辣",
  中辣: "香辣",
  特辣: "香辣",
  辣: "香辣",
  酸辣: "微辣",
  海鲜: "海鲜",
  含海鲜: "海鲜",
  水产: "海鲜",
  鱼虾: "海鲜",
  含牛羊: "含牛羊",
  牛羊: "含牛羊",
  牛肉: "含牛羊",
  羊肉: "含牛羊",
  素食: "素食",
  可素食: "素食",
  全素: "素食",
  纯素: "素食",
  蛋奶素: "素食",
  素菜: "素食",
  低脂: "低脂",
  减脂: "低脂",
  轻食: "低脂",
  清淡: "低脂",
  低卡: "低脂",
  无麸质: "无麸质",
  含酒: "含酒",
  含酒精: "含酒",
  酒香: "含酒",
};

function stripCaveat(raw: string) {
  return raw
    .trim()
    .replace(/[（(][^）)]*[）)]?/g, "")
    .replace(/[，,。；;：:].*$/, "")
    .trim();
}

/**
 * Normalize any array of raw/legacy/AI-generated tags into the canonical 9-tag set,
 * enforcing mutual exclusivity (at most one spice tag; 素食 never paired with 海鲜/含牛羊)
 * and preserving canonical display order.
 */
export function normalizeDietaryTags(raw: unknown): StandardDietaryTag[] {
  const list = Array.isArray(raw) ? raw : [];
  const collected = new Set<StandardDietaryTag>();
  for (const item of list) {
    if (typeof item !== "string") continue;
    const cleaned = stripCaveat(item);
    if (!cleaned) continue;
    const mapped = STANDARD_SET.has(cleaned)
      ? (cleaned as StandardDietaryTag)
      : LEGACY_TAG_MAP[cleaned];
    if (mapped) collected.add(mapped);
  }
  // Enforce mutually exclusive spice level: 香辣 > 微辣 > 不辣
  if (collected.has("香辣")) {
    collected.delete("微辣");
    collected.delete("不辣");
  } else if (collected.has("微辣")) {
    collected.delete("不辣");
  }
  // Enforce 素食 vs 海鲜 / 含牛羊 exclusivity
  if (collected.has("海鲜") || collected.has("含牛羊")) {
    collected.delete("素食");
  }
  return STANDARD_DIETARY_TAGS.filter((tag) => collected.has(tag));
}

export type RecipeTagSource = {
  name: string;
  category?: string;
  flavor?: string;
  description?: string;
  ingredients?: Array<{ name?: string; unit?: string; type?: string }>;
  steps?: string[];
};

const HOT_SPICY_RE = /干辣椒|小米辣|小米椒|朝天椒|二荆条|豆瓣酱|郫县|辣椒油|辣椒面|麻辣|香辣|水煮|毛血旺|藤椒|花椒油|剁椒|泡椒|红油|辣子/;
const MILD_SPICY_RE = /青椒|线椒|杭椒|微辣|胡椒|黑胡椒|白胡椒|酸辣|泰式|咖喱|沙茶|青花椒|木姜子/;
const SEAFOOD_RE = /虾|蟹|鱼|贝|蛤|蛏|螺|鱿|章鱼|墨鱼|蚝|生蚝|鲍|扇贝|带子|海参|海鲜|花甲|蛏子|黄花鱼|鲈鱼|鲅鱼|三文鱼|鳕鱼|带鱼|鲫鱼|鳗|小龙虾/;
const BEEF_LAMB_RE = /牛肉|牛腩|牛排|牛肋|肥牛|牛筋|牛尾|牛肚|牛百叶|牛油|牛骨|羊肉|羊排|羊腿|羊蝎子|肥羊|羊腩|羊油/;
const MEAT_RE = /猪|五花肉|排骨|里脊|梅花肉|肉末|肉丝|肉片|牛|羊|鸡|鸡翅|鸡腿|鸡胸|鸭|鹅|火腿|培根|腊肉|腊肠|香肠|大肠|肥肠|蹄|猪蹄|骨头|高汤|浓汤宝|猪油|蚝油|鱼露|虾皮|虾米/;
const LOW_FAT_POSITIVE_RE = /清蒸|白灼|凉拌|拍黄瓜|鸡胸|水煮菜|手撕包菜|冬瓜|丝瓜|西兰花|时蔬|沙拉|轻食|减脂|低脂|清炒|白切|清炖/;
const HIGH_FAT_RE = /红烧肉|五花肉|扣肉|东坡肉|油炸|酥肉|糖醋排骨|油焖|干煸|锅包肉|回锅肉|炸鸡|天妇罗|黄油|奶油|芝士|猪油|肥肠|猪蹄|腊肉|培根|拔丝|葱油/;
const GLUTEN_RE = /面粉|面条|挂面|意面|拉面|拌面|炒面|饺子|馄饨|包子|馒头|面包|吐司|面包糠|淀粉|生粉|酱油|生抽|老抽|蚝油|豆瓣酱|甜面酱|黄豆酱|麦芽|啤酒|大麦|小麦|面筋|油条|饼|春卷/;
const ALCOHOL_RE = /料酒|黄酒|花雕|啤酒|红酒|白酒|米酒|醪糟|清酒|威士忌|朗姆|白兰地|绍兴酒|酒酿/;

/** Local rule-based fallback tagger when Qwen API is unavailable or omits a dish. */
export function inferDietaryTagsFromRecipe(recipe: RecipeTagSource): StandardDietaryTag[] {
  const ingredientNames = (recipe.ingredients || []).map((item) => item.name || "").join(" ");
  const text = [recipe.name, recipe.category || "", recipe.flavor || "", recipe.description || "", ingredientNames, (recipe.steps || []).join(" ")].join(" ");
  const tags: StandardDietaryTag[] = [];

  if (HOT_SPICY_RE.test(text)) tags.push("香辣");
  else if (MILD_SPICY_RE.test(text)) tags.push("微辣");
  else tags.push("不辣");

  const hasSeafood = SEAFOOD_RE.test(text);
  const hasBeefLamb = BEEF_LAMB_RE.test(text);
  const hasMeat = hasBeefLamb || MEAT_RE.test(text);
  if (hasSeafood) tags.push("海鲜");
  if (hasBeefLamb) tags.push("含牛羊");
  if (!hasSeafood && !hasMeat) tags.push("素食");

  if (LOW_FAT_POSITIVE_RE.test(text) && !HIGH_FAT_RE.test(text)) tags.push("低脂");
  if (!GLUTEN_RE.test(text)) tags.push("无麸质");
  if (ALCOHOL_RE.test(text)) tags.push("含酒");

  return normalizeDietaryTags(tags);
}
