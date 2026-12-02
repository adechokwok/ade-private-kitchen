export const STANDARD_DIETARY_TAGS = [
  "不辣",
  "微辣",
  "香辣",
  "海鲜",
  "含猪肉",
  "含牛羊",
  "素食",
  "低脂",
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
  含猪肉: "含猪肉",
  猪肉: "含猪肉",
  猪: "含猪肉",
  五花肉: "含猪肉",
  排骨: "含猪肉",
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
 * enforcing mutual exclusivity (at most one spice tag; 素食 never paired with 海鲜/含猪肉/含牛羊)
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
  // Enforce 素食 vs 海鲜 / 含猪肉 / 含牛羊 exclusivity
  if (collected.has("海鲜") || collected.has("含猪肉") || collected.has("含牛羊")) {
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

// Strict evidence regexes (false-positive terms like 鱼香/蚝油/牛油果/鸡蛋/鸡精 are stripped before matching)
const SEAFOOD_RE = /大虾|鲜虾|基围虾|明虾|白虾|黑虎虾|虾仁|虾滑|皮皮虾|小龙虾|龙虾|虾尾|对虾|海虾|河虾|螃蟹|大闸蟹|梭子蟹|青蟹|蟹肉|蟹黄|蟹棒|鲈鱼|黄花鱼|带鱼|鳕鱼|三文鱼|鲫鱼|草鱼|黑鱼|鳜鱼|桂鱼|多宝鱼|石斑鱼|鲅鱼|鲳鱼|秋刀鱼|鳗鱼|鳝鱼|泥鳅|鱼片|鱼头|鱼块|鱼腩|鱼尾|鱼丸|鱼排|鱿鱼|墨鱼|章鱼|八爪鱼|花甲|蛤蜊|蛏子|生蚝|牡蛎|扇贝|带子|鲍鱼|海参|海螺|田螺|螺蛳|海鲜|水产|虾皮|虾米|海米|干贝|瑶柱|海蜇|紫菜虾/;
const BEEF_LAMB_RE = /牛肉|牛腩|牛排|牛肋|肥牛|牛筋|牛尾|牛肚|牛百叶|牛油|牛骨|牛舌|牛腱|牛里脊|黄牛|和牛|牛蛙肉|牛肉末|牛肉片|牛肉丝|牛肉粒|羊肉|羊排|羊腿|羊蝎子|肥羊|羊腩|羊油|羊杂|羊肚|羊蹄|羊肉片|羊肉卷|羊肉串/;
const PORK_EXPLICIT_RE = /猪肉|五花肉|猪五花|排骨|猪排|小排|肋排|猪里脊|梅花肉|猪梅肉|猪蹄|猪脚|猪肘|肘子|猪肚|肥肠|猪大肠|大肠|猪肝|猪腰|猪心|猪血|猪皮|猪油|猪骨|筒骨|扇骨|脊骨|前腿肉|后腿肉|夹心肉|腊肉|培根|火腿|午餐肉|香肠|腊肠|广式腊肠|肉松|叉烧|回锅肉|红烧肉|东坡肉|扣肉|糖醋里脊|锅包肉|鱼香肉丝|京酱肉丝|把子肉|卤肉|狮子头|四喜丸子|小酥肉|猪颈肉|松板肉|猪扒/;
const GENERIC_MEAT_RE = /肉末|肉糜|肉馅|肉丝|肉片|肉丁|肉块|瘦肉|肥肉|里脊/;
const POULTRY_MEAT_RE = /鸡胸|鸡腿|鸡翅|鸡中翅|翅根|鸡爪|凤爪|鸡肉|鸡块|鸡丁|鸡丝|鸡架|整鸡|三黄鸡|乌鸡|土鸡|老母鸡|童子鸡|鸡胗|鸡心|鸡肝|鸭肉|鸭腿|鸭翅|鸭掌|鸭血|鸭肠|鸭脖|老鸭|烤鸭|盐水鸭|鹅肉|鹅掌|鸽子|乳鸽|鹌鹑|牛蛙/;
const NON_VEG_BROTH_RE = /高汤|鸡汤|骨汤|骨头汤|猪骨汤|牛骨汤|肉汤|猪油|牛油|鸡油|蚝油|鱼露|虾酱|肉松/;

const LOW_FAT_POSITIVE_RE = /清蒸|白灼|凉拌|拍黄瓜|鸡胸|水煮菜|手撕包菜|冬瓜|丝瓜|西兰花|时蔬|沙拉|轻食|减脂|低脂|清炒|白切|清炖/;
const HIGH_FAT_RE = /红烧肉|五花肉|扣肉|东坡肉|油炸|酥肉|糖醋排骨|油焖|干煸|锅包肉|回锅肉|炸鸡|天妇罗|黄油|奶油|芝士|猪油|肥肠|猪蹄|腊肉|培根|拔丝|葱油|梅菜扣肉/;
const ALCOHOL_RE = /料酒|黄酒|花雕|啤酒|红酒|白酒|米酒|醪糟|清酒|威士忌|朗姆|白兰地|绍兴酒|酒酿|二锅头|梅子酒/;

function analyzeRecipeEvidence(recipe: RecipeTagSource) {
  const ingredientNames = (recipe.ingredients || []).map((item) => item.name || "").join(" ");
  const primaryRaw = `${recipe.name} ${ingredientNames}`;
  const allRaw = [recipe.name, recipe.category || "", recipe.flavor || "", recipe.description || "", ingredientNames, (recipe.steps || []).join(" ")].join(" ");

  const primaryForBeef = primaryRaw.replace(/牛油果|牛奶|牛蒡|牛蛙/g, "");
  const primaryForSeafood = primaryRaw.replace(/鱼香|蚝油|鲍汁/g, "");
  const primaryForPoultry = primaryRaw.replace(/鸡蛋|鸭蛋|鹅蛋|皮蛋|咸蛋|鸡精|鸡粉|鸡汁|鸡毛菜|鸡头米/g, "");

  const hasBeefLamb = BEEF_LAMB_RE.test(primaryForBeef);
  const hasSeafood = SEAFOOD_RE.test(primaryForSeafood);
  const hasPoultry = POULTRY_MEAT_RE.test(primaryForPoultry);

  const primaryWithoutOtherMeats = primaryRaw
    .replace(/牛肉末|牛肉片|牛肉丝|牛肉粒|牛肉馅|羊肉末|羊肉片|鸡肉末|鸡肉丝|鸡肉片|鸡胸肉|鸡腿肉|鸭肉丝|鸭肉片|鱼肉片|虾肉|蟹肉|牛里脊/g, "");
  const hasPork = PORK_EXPLICIT_RE.test(primaryRaw)
    || (!hasBeefLamb && !hasPoultry && !hasSeafood && GENERIC_MEAT_RE.test(primaryWithoutOtherMeats));

  const hasAlcohol = ALCOHOL_RE.test(allRaw);
  const hasAnyAnimal = hasBeefLamb || hasPork || hasSeafood || hasPoultry || NON_VEG_BROTH_RE.test(allRaw);
  const isHighFat = HIGH_FAT_RE.test(allRaw);

  return { hasBeefLamb, hasPork, hasSeafood, hasPoultry, hasAlcohol, hasAnyAnimal, isHighFat, allRaw };
}

/**
 * Fact-check AI-suggested tags against the recipe's actual name/ingredients/steps so AI
 * cannot hallucinate 含猪肉 / 含牛羊 / 海鲜 / 含酒 / 素食 on dishes that lack those ingredients.
 */
export function refineDietaryTagsWithRecipe(aiTags: unknown, recipe: RecipeTagSource): StandardDietaryTag[] {
  const evidence = analyzeRecipeEvidence(recipe);
  const next = new Set<StandardDietaryTag>(normalizeDietaryTags(aiTags));

  // Ensure a spice tag is always present (respect AI's spice choice when provided)
  if (!next.has("香辣") && !next.has("微辣") && !next.has("不辣")) {
    if (HOT_SPICY_RE.test(evidence.allRaw)) next.add("香辣");
    else if (MILD_SPICY_RE.test(evidence.allRaw)) next.add("微辣");
    else next.add("不辣");
  }

  // Strictly ground factual ingredient tags in actual recipe evidence
  if (evidence.hasSeafood) next.add("海鲜"); else next.delete("海鲜");
  if (evidence.hasPork) next.add("含猪肉"); else next.delete("含猪肉");
  if (evidence.hasBeefLamb) next.add("含牛羊"); else next.delete("含牛羊");
  if (evidence.hasAlcohol) next.add("含酒"); else next.delete("含酒");

  if (evidence.hasAnyAnimal) {
    next.delete("素食");
  }
  if (evidence.isHighFat) {
    next.delete("低脂");
  }

  return normalizeDietaryTags([...next]);
}

/** Local rule-based fallback tagger when Qwen API is unavailable or omits a dish. */
export function inferDietaryTagsFromRecipe(recipe: RecipeTagSource): StandardDietaryTag[] {
  const evidence = analyzeRecipeEvidence(recipe);
  const tags: StandardDietaryTag[] = [];

  if (HOT_SPICY_RE.test(evidence.allRaw)) tags.push("香辣");
  else if (MILD_SPICY_RE.test(evidence.allRaw)) tags.push("微辣");
  else tags.push("不辣");

  if (evidence.hasSeafood) tags.push("海鲜");
  if (evidence.hasPork) tags.push("含猪肉");
  if (evidence.hasBeefLamb) tags.push("含牛羊");
  if (!evidence.hasAnyAnimal) tags.push("素食");

  if (LOW_FAT_POSITIVE_RE.test(evidence.allRaw) && !evidence.isHighFat) tags.push("低脂");
  if (evidence.hasAlcohol) tags.push("含酒");

  return normalizeDietaryTags(tags);
}
