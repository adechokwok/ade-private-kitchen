export type StoryPhotoItem = {
  id: string;
  url: string;
  objectPosition?: string;
};

export type StoryGalleryConfig = {
  heroImage: StoryPhotoItem;
  chefPortrait: StoryPhotoItem;
  dishDeck: StoryPhotoItem[];
  kitchenDeck: StoryPhotoItem[];
};

export const STORY_GALLERY_SETTING_KEY = "story_gallery_v1";

export const DEFAULT_STORY_GALLERY: StoryGalleryConfig = {
  heroImage: {
    id: "hero-plating",
    url: "/story/hero-plating.jpg",
    objectPosition: "center 24%",
  },
  chefPortrait: {
    id: "chef-portrait-film",
    url: "/story/chef-portrait-film.jpg",
    objectPosition: "center 20%",
  },
  dishDeck: [
    { id: "dish-wings", url: "/story/story-wings.jpg" },
    { id: "dish-noodle", url: "/story/story-noodle.jpg" },
    { id: "dish-shrimp", url: "/story/story-shrimp.jpg", objectPosition: "center 75%" },
    { id: "dish-tomato", url: "/story/story-tomato.jpg" },
    { id: "dish-ribs", url: "/story/story-ribs.jpg" },
    { id: "dish-fish", url: "/story/story-fish.jpg" },
    { id: "dish-salmon", url: "/story/story-salmon.jpg" },
    { id: "dish-puff", url: "/story/story-puff.jpg" },
  ],
  kitchenDeck: [
    { id: "kitchen-ham-hands", url: "/story/story-ham-hands.jpg" },
    { id: "kitchen-bar-prep", url: "/story/story-bar-prep.jpg" },
    { id: "kitchen-prep", url: "/story/story-prep.jpg" },
    { id: "kitchen-counter", url: "/story/story-counter.jpg" },
    { id: "kitchen-chicken", url: "/story/story-chicken.jpg" },
    { id: "kitchen-table", url: "/story/story-table.jpg" },
    { id: "kitchen-squirtle", url: "/story/story-squirtle.jpg" },
  ],
};

export const BUILTIN_STORY_PRESETS: Array<{ label: string; url: string; objectPosition?: string }> = [
  { label: "主厨专注摆盘（默认首图）", url: "/story/hero-plating.jpg", objectPosition: "center 24%" },
  { label: "主厨暖调半身照（默认形象照）", url: "/story/chef-portrait-film.jpg", objectPosition: "center 20%" },
  { label: "原首图 · 慢炖牛肉锅", url: "/story/hero-pot.jpg", objectPosition: "center 34%" },
  { label: "原形象照 · 胶片人像", url: "/story/chef-ade.jpg", objectPosition: "center" },
  { label: "火腿奶酪手部特写", url: "/story/story-ham-hands.jpg" },
  { label: "吧台温情备菜", url: "/story/story-bar-prep.jpg" },
];

function isSafeStoryUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed || trimmed.length > 500) return false;
  return (
    trimmed.startsWith("/story/") ||
    trimmed.startsWith("/api/story-gallery/image/") ||
    trimmed.startsWith("/api/dish-images/") ||
    trimmed.startsWith("/api/dish-gallery/")
  );
}

function sanitizePhotoItem(raw: unknown, fallbackId: string): StoryPhotoItem | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  const url = typeof obj.url === "string" ? obj.url.trim() : "";
  if (!isSafeStoryUrl(url)) return null;
  const id = typeof obj.id === "string" && obj.id.trim() ? obj.id.trim().slice(0, 64) : fallbackId;
  const objectPosition = typeof obj.objectPosition === "string" && obj.objectPosition.trim()
    ? obj.objectPosition.trim().slice(0, 40)
    : undefined;
  return objectPosition ? { id, url, objectPosition } : { id, url };
}

export function normalizeStoryGalleryConfig(raw: unknown): StoryGalleryConfig {
  if (!raw || typeof raw !== "object") return DEFAULT_STORY_GALLERY;
  const obj = raw as Record<string, unknown>;
  const heroImage = sanitizePhotoItem(obj.heroImage, DEFAULT_STORY_GALLERY.heroImage.id) || DEFAULT_STORY_GALLERY.heroImage;
  const chefPortrait = sanitizePhotoItem(obj.chefPortrait, DEFAULT_STORY_GALLERY.chefPortrait.id) || DEFAULT_STORY_GALLERY.chefPortrait;

  const parseDeck = (value: unknown, fallback: StoryPhotoItem[], prefix: string): StoryPhotoItem[] => {
    if (!Array.isArray(value)) return fallback;
    const cleaned: StoryPhotoItem[] = [];
    for (let i = 0; i < value.length && cleaned.length < 24; i++) {
      const item = sanitizePhotoItem(value[i], `${prefix}-${i + 1}`);
      if (item) cleaned.push(item);
    }
    return cleaned.length > 0 ? cleaned : fallback;
  };

  return {
    heroImage,
    chefPortrait,
    dishDeck: parseDeck(obj.dishDeck, DEFAULT_STORY_GALLERY.dishDeck, "dish"),
    kitchenDeck: parseDeck(obj.kitchenDeck, DEFAULT_STORY_GALLERY.kitchenDeck, "kitchen"),
  };
}
