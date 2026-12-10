import type { Dish, Ingredient } from "./menu";
import type { ProductionDishSnapshot } from "./production-menu";

export type Cart = Record<string, number>;
export type OrderItem = { dishId: string; quantity: number };
export type DishSnapshot = ProductionDishSnapshot;
export type PublishedMenuDish = { name: string; description: string; recipeSnapshot?: DishSnapshot };
export type PublishedMenuCourse = { id: BanquetCourse; label: string; english: string; dishes: PublishedMenuDish[] };
export type PublishedMenu = {
  title: string;
  date: string;
  time?: string;
  message: string;
  template: BanquetTemplate;
  templateName: string;
  subtitle: string;
  occasion: string;
  fontId?: BanquetFontId;
  showDescriptions?: boolean;
  textScale?: number;
  guestCount?: number;
  chefCredit?: string;
  courses: PublishedMenuCourse[];
};
export type Order = {
  id: string;
  customerName: string;
  mealDate: string;
  guestCount: number;
  note: string;
  dishes: string;
  dishSnapshot: string;
  dishesUpdatedAt: string;
  inviteId: string;
  guestToken: string;
  progressNote: string;
  statusUpdatedAt: string;
  statusReadAt: string;
  publishedMenu: string;
  publishedMenuUpdatedAt: string;
  menuReadAt: string;
  archivedAt: string;
  status: "new" | "confirmed" | "shopping" | "preparing" | "done" | "cancelled";
  createdAt: string;
};
export type ManagedDish = Dish & { active: boolean; isCustom: true; createdAt?: string };
export type IngredientRow = Ingredient & { rowId: string };
export type MenuCategory = { id: string; name: string; emoji: string; sortOrder: number };
export type PantryItem = { id: string; name: string; amount: number; unit: string; type: Ingredient["type"]; location: string };
export type RecipeDraft = {
  name: string;
  category: string;
  description: string;
  slogan: string;
  flavor: string;
  minutes: number;
  baseServings?: number;
  source: string;
  ingredients: Ingredient[];
  steps: string[];
  confidenceNotes: string[];
  featured?: boolean;
  available?: boolean;
  soldOut?: boolean;
  seasons?: string[];
  occasions?: string[];
  dietary?: string[];
  imagePosition?: string;
  difficulty?: string;
  recipeSummary?: string;
  missingChecks?: string[];
  substitutions?: Array<{ ingredient: string; alternatives: string[]; note: string }>;
};
export type BulkRecipePreview = {
  total: number;
  toInsert: number;
  toUpdate: number;
  categories: string[];
  sampleNames: string[];
  fingerprint: string;
  fileName: string;
};
export type BulkRecipeResult = { total: number; inserted: number; updated: number; totalDishes: number; backupFile: string };
export type SharedSummary = {
  guests: Array<{ id: string; displayName: string }>;
  selections: Array<{ guestId: string; displayName: string; items: OrderItem[] }>;
  aggregate: OrderItem[];
  orderToken: string;
};
export type DinnerInvite = {
  id: string;
  token: string;
  title: string;
  message: string;
  mealDate: string;
  theme: "warm" | "romance" | "fine" | "festival";
  dishIds: string[];
  recommendedDishIds: string[];
  mode: "single" | "shared";
  passcode?: string;
  sharedOrderId?: string;
  sharedSummary?: SharedSummary;
  active: boolean;
  createdAt: string;
};
export type SharedDinner = {
  mode: "shared";
  guests: Array<{ id: string; displayName: string }>;
  selections: Array<{ guestId: string; displayName: string; items: OrderItem[] }>;
  aggregate: OrderItem[];
  guestToken: string;
  guestId: string;
  orderToken: string;
  isChef?: boolean;
};
export type DinnerJournal = {
  id: string;
  inviteId: string;
  orderId: string;
  title: string;
  note: string;
  imageUrls: string[];
  updatedAt?: string;
  createdAt: string;
};
export type RecipeScreenshot = { id: string; file: File; preview: string; rotation: 0 | 90 | 180 | 270 };
export type ImageCrop = { x: number; y: number; zoom: number };
export type BanquetCourse = "starter" | "main" | "staple" | "soup";
export type BanquetItem = { dishId: string; course: BanquetCourse; snapshot?: Dish };
export type BanquetDraft = {
  template: BanquetTemplate;
  items: BanquetItem[];
  title: string;
  templateName: string;
  date: string;
  time?: string;
  message: string;
  subtitle: string;
  occasion: string;
  chefCredit: string;
  fontId?: BanquetFontId;
  showDescriptions?: boolean;
  textScale?: number;
  guestCount: number;
  courseEdits: Partial<Record<BanquetCourse, { label: string; english: string }>>;
  dishEdits: Record<string, { name: string; description: string }>;
};
export type BanquetTemplate =
  | "home"
  | "romance"
  | "fine"
  | "spring"
  | "midautumn"
  | "birthday"
  | "housewarming"
  | "summer"
  | "christmas"
  | "brunch"
  | "jiangnan"
  | "hotpot"
  | "birthday-party"
  | "archive-ledger"
  | "xuan-paper"
  | "ingredient-atlas"
  | "antique-post"
  | "bistro-handwritten";
export type BanquetFontId = string;
export type ChefView = "accepting" | "shopping" | "cooking" | "serving" | "banquet" | "menuManager" | "invitations" | "storyGallery" | "journals" | "dataTransfer";
export type StatusUpdateDraft = { orderId: string; status: Order["status"]; note: string };
