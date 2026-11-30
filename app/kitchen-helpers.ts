import { displayIngredientAmount } from "./ingredient-units";
import { normalizeDietaryTags } from "./dietary-tags";
import { BUILTIN_MENU_FONTS, SYSTEM_MENU_FONT, TEMPLATE_DEFAULT_FONTS, type MenuFont } from "./menu-fonts-shared";
import type {
  BanquetCourse,
  BanquetFontId,
  BanquetItem,
  BanquetTemplate,
  DishSnapshot,
  IngredientRow,
  Order,
  OrderItem,
  PublishedMenu,
} from "./kitchen-types";

export const banquetCourses: Array<{ id: BanquetCourse; label: string; english: string }> = [
  { id: "starter", label: "开胃前菜", english: "APPETIZER" },
  { id: "main", label: "主厨热菜", english: "MAIN COURSE" },
  { id: "staple", label: "主食点心", english: "STAPLE" },
  { id: "soup", label: "汤饮甜品", english: "SOUP & DESSERT" },
];

export const banquetCourseOrder: Record<BanquetCourse, number> = {
  starter: 0,
  main: 1,
  staple: 2,
  soup: 3,
};

export const banquetFonts: MenuFont[] = [
  SYSTEM_MENU_FONT,
  ...BUILTIN_MENU_FONTS.map((font) => ({
    id: font.id,
    name: font.name,
    style: font.style,
    kind: font.kind,
    format: font.format,
    fileUrl: `/api/menu-fonts/${font.id}/file`,
  })),
];
export const validBanquetFonts = new Set<BanquetFontId>(banquetFonts.map((font) => font.id));
export const defaultBanquetFont: BanquetFontId = TEMPLATE_DEFAULT_FONTS.home;

export function defaultFontForTemplate(template: BanquetTemplate, fonts: MenuFont[]) {
  const preferred = TEMPLATE_DEFAULT_FONTS[template] || SYSTEM_MENU_FONT.id;
  return fonts.some((font) => font.id === preferred) ? preferred : SYSTEM_MENU_FONT.id;
}

export function sortBanquetItemsByCourse(items: BanquetItem[]) {
  return items
    .map((item, index) => ({ item, index }))
    .sort((left, right) => banquetCourseOrder[left.item.course] - banquetCourseOrder[right.item.course] || left.index - right.index)
    .map(({ item }) => item);
}

export const banquetTemplates: Array<{
  id: BanquetTemplate;
  name: string;
  occasion: string;
  subtitle: string;
  mark: string;
  defaultTitle: string;
  defaultMessage: string;
}> = [
  { id: "home", name: "温馨家宴", occasion: "亲友小聚", subtitle: "一桌家常味，都是惦念", mark: "家", defaultTitle: "今晚家宴", defaultMessage: "为喜欢的人认真做一桌饭" },
  { id: "romance", name: "二人世界", occasion: "约会 · 纪念日", subtitle: "TONIGHT, JUST FOR US", mark: "♡", defaultTitle: "两个人的晚餐", defaultMessage: "把今晚留给好菜，也留给彼此" },
  { id: "fine", name: "Fine Dining", occasion: "正式晚宴", subtitle: "A PRIVATE DINING EXPERIENCE", mark: "FD", defaultTitle: "主厨私宴", defaultMessage: "一道一道，认真呈上今晚的心意" },
  { id: "spring", name: "新春团圆", occasion: "春节 · 除夕", subtitle: "岁岁常欢愉，年年皆胜意", mark: "春", defaultTitle: "新春团圆宴", defaultMessage: "围坐一桌，共尝新岁好味" },
  { id: "midautumn", name: "中秋雅宴", occasion: "中秋 · 赏月", subtitle: "清风明月，人间团圆", mark: "月", defaultTitle: "月下团圆宴", defaultMessage: "月满杯满，愿人长久" },
  { id: "birthday", name: "生日烛光", occasion: "生日 · 庆祝", subtitle: "MAKE A WISH TONIGHT", mark: "★", defaultTitle: "生日晚宴", defaultMessage: "愿新一岁有好味，也有更多好事发生" },
  { id: "housewarming", name: "乔迁暖居", occasion: "新家 · 暖房", subtitle: "NEW HOME, WARM TABLE", mark: "宅", defaultTitle: "乔迁暖居宴", defaultMessage: "新居有烟火，往后皆是好日子" },
  { id: "summer", name: "夏日晚风", occasion: "露台 · 小聚", subtitle: "A BREEZY SUMMER TABLE", mark: "夏", defaultTitle: "夏日晚风宴", defaultMessage: "趁晚风温柔，一起慢慢吃饭" },
  { id: "christmas", name: "冬日圣诞", occasion: "圣诞 · 冬夜", subtitle: "A COZY WINTER FEAST", mark: "✦", defaultTitle: "冬日圣诞小宴", defaultMessage: "灯火温暖，愿今晚的快乐如约而至" },
  { id: "brunch", name: "周末早午餐", occasion: "周末 · Brunch", subtitle: "SLOW MORNING, GOOD FOOD", mark: "☀", defaultTitle: "周末早午餐", defaultMessage: "睡到自然醒，再认真吃一顿" },
  { id: "jiangnan", name: "江南雅集", occasion: "品茶 · 雅聚", subtitle: "烟雨入席，清味成章", mark: "雅", defaultTitle: "江南清雅宴", defaultMessage: "慢品一席江南味，也慢叙这一晚" },
  { id: "hotpot", name: "围炉夜话", occasion: "火锅 · 好友局", subtitle: "围炉有热气，举筷皆欢喜", mark: "炉", defaultTitle: "今晚围炉", defaultMessage: "锅里滚着热气，桌边坐着想见的人" },
  { id: "birthday-party", name: "欢乐生日派对", occasion: "生日 · 好友欢聚", subtitle: "CAKE, CHEERS & HAPPY TEARS", mark: "🎂", defaultTitle: "今天你最大", defaultMessage: "愿望交给蜡烛，好吃的交给阿德" },
  { id: "archive-ledger", name: "复古档案卡", occasion: "好友私厨 · 趣味小聚", subtitle: "A LITTLE ARCHIVE OF GOOD TASTE", mark: "档", defaultTitle: "今日私厨菜单", defaultMessage: "把这一桌好味道，认真登记给老朋友" },
  { id: "xuan-paper", name: "宣纸手书", occasion: "雅宴 · 私房菜单", subtitle: "一纸清欢，慢尝人间", mark: "笺", defaultTitle: "一席清味", defaultMessage: "纸短情长，菜热情也热" },
  { id: "ingredient-atlas", name: "黑底食材图鉴", occasion: "创意菜单 · 主厨私宴", subtitle: "AN INGREDIENT FIELD GUIDE", mark: "鉴", defaultTitle: "风味图鉴", defaultMessage: "从一味食材开始，慢慢认识今晚" },
  { id: "antique-post", name: "仿古宴帖", occasion: "家宴 · 传统雅集", subtitle: "古帖新宴 · 故友相逢", mark: "帖", defaultTitle: "家宴请帖", defaultMessage: "循着旧帖来赴宴，尝一桌新鲜滋味" },
  { id: "bistro-handwritten", name: "暖灯手写菜单", occasion: "夜宴 · 好友小馆", subtitle: "TONIGHT AT ADE'S TABLE", mark: "夜", defaultTitle: "今晚菜单", defaultMessage: "灯暖，菜热，熟悉的人刚好都在" },
];

export const statusLabel = { new: "待确认", confirmed: "已确认", shopping: "买菜中", preparing: "制作中", done: "已开饭", cancelled: "已取消" };
export const cookingStages: Array<{ id: Order["status"]; label: string }> = [
  { id: "confirmed", label: "接单" },
  { id: "shopping", label: "买菜" },
  { id: "preparing", label: "制作" },
  { id: "done", label: "开饭" },
];
export const statusProgressIndex: Record<Order["status"], number> = { new: -1, confirmed: 0, shopping: 1, preparing: 2, done: 3, cancelled: -1 };
export const statusUpdateNotes: Partial<Record<Order["status"], string>> = {
  confirmed: "饭局确认好啦，我会按时准备。",
  shopping: "正在挑新鲜食材，等你带着好胃口来。",
  preparing: "厨房已经开火，香味正在慢慢冒出来。",
  done: "开饭啦，今晚要吃得开心。",
  cancelled: "这场饭局先暂停，等我们下次再好好约。",
};
export const statusUpdateActionLabel: Partial<Record<Order["status"], string>> = {
  confirmed: "确认接单",
  shopping: "开始买菜",
  preparing: "开始制作",
  done: "通知开饭",
  cancelled: "发送取消通知",
};
export const statusUpdateSuccessNotice: Partial<Record<Order["status"], string>> = {
  confirmed: "已确认接单，朋友端已收到进度提醒",
  shopping: "已开始买菜，朋友端已收到进度提醒",
  preparing: "已开始制作，朋友端已收到进度提醒",
};
export const isArchivedOrder = (order: Order) => Boolean(order.archivedAt);
export const isActiveKitchenOrder = (order: Order) => !isArchivedOrder(order) && order.status !== "done" && order.status !== "cancelled";
export const categoryEmoji: Record<string, string> = {
  全部: "✦", 未分类: "📥", 家常热炒: "🍳", 江浙风味: "🌿", 川湘小馆: "🌶", 汤羹主食: "🥣", 海鲜: "🦐", 家常菜: "🥢",
};

export function parseItems(order: Order): OrderItem[] {
  try {
    return JSON.parse(order.dishes) as OrderItem[];
  } catch {
    return [];
  }
}

export function parseDishSnapshot(order: Order): DishSnapshot[] {
  try { return JSON.parse(order.dishSnapshot || "[]") as DishSnapshot[]; } catch { return []; }
}

export function parsePublishedMenu(order?: Order): PublishedMenu | null {
  if (!order?.publishedMenu) return null;
  try { return JSON.parse(order.publishedMenu) as PublishedMenu; } catch { return null; }
}

const vagueIngredientUnits = new Set(["适量", "少许", "若干", "按需", "随意", "一点"]);

export function formatAmount(value: number, unit: string) {
  const display = displayIngredientAmount(value, unit);
  if (vagueIngredientUnits.has(display.unit.trim())) return display.unit.trim();
  const rounded = Number.isInteger(display.amount) ? display.amount : Number(display.amount.toFixed(1));
  return `${rounded}${display.unit}`;
}

export function dishThumbnailUrl(value?: string) {
  if (!value || !value.startsWith("/api/dish-images/")) return value || "";
  return `${value}${value.includes("?") ? "&" : "?"}size=thumb`;
}

export function sharedGuestStorageKey(token: string) {
  return `ade-kitchen-shared-guest:${token}`;
}

export function formatClockMinutes(value: number) {
  const normalized = ((value % 1440) + 1440) % 1440;
  return `${String(Math.floor(normalized / 60)).padStart(2, "0")}:${String(normalized % 60).padStart(2, "0")}`;
}

export function formatCountdown(milliseconds: number) {
  const seconds = Math.max(0, Math.ceil(milliseconds / 1000));
  const minutes = Math.floor(seconds / 60);
  return `${String(minutes).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
}

export function createClientRowId() {
  const webCrypto = globalThis.crypto;
  if (typeof webCrypto?.randomUUID === "function") return webCrypto.randomUUID();
  if (typeof webCrypto?.getRandomValues === "function") {
    const values = new Uint8Array(16);
    webCrypto.getRandomValues(values);
    return Array.from(values, (value) => value.toString(16).padStart(2, "0")).join("");
  }
  return Date.now().toString(16).padStart(16, "0") + Math.floor(Math.random() * Number.MAX_SAFE_INTEGER).toString(16).padStart(16, "0");
}

export const newIngredientRow = (): IngredientRow => ({
  rowId: createClientRowId(), name: "", amount: 100, unit: "g", type: "生鲜",
});

/** Strip verbose parenthetical caveats from dietary tags for clean guest-facing menu cards. */
export function formatGuestDietaryTag(raw: string) {
  const cleaned = raw
    .replace(/[（(][^）)]*[）)]?/g, "")
    .replace(/[，,。；;：:].*$/, "")
    .trim();
  return cleaned.slice(0, 8);
}

export function cleanGuestDietaryTags(tags?: string[]) {
  if (!tags?.length) return [];
  const normalized = normalizeDietaryTags(tags);
  if (normalized.length) return normalized;
  return Array.from(new Set(tags.map(formatGuestDietaryTag).filter(Boolean)));
}
