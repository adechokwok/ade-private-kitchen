"use client";

import { useEffect, useRef, useState } from "react";
import type { ManagedDish } from "../kitchen-types";
import {
  BUILTIN_STORY_PRESETS,
  DEFAULT_STORY_GALLERY,
  normalizeStoryGalleryConfig,
  type StoryGalleryConfig,
  type StoryPhotoItem,
} from "../story-gallery";

type DeckKey = "dishDeck" | "kitchenDeck";

export function StoryGalleryManager({
  dishes,
  onNotice,
}: {
  dishes: ManagedDish[];
  onNotice: (message: string) => void;
}) {
  const [gallery, setGallery] = useState<StoryGalleryConfig>(DEFAULT_STORY_GALLERY);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [selectedDishUrl, setSelectedDishUrl] = useState("");
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const uploadHandlerRef = useRef<((files: FileList) => Promise<void>) | null>(null);

  const dishesWithPhoto = dishes.filter((dish) => dish.active !== false && Boolean(dish.imageUrl));

  useEffect(() => {
    let active = true;
    fetch("/api/story-gallery", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { gallery?: unknown } | null) => {
        if (active && data?.gallery) {
          setGallery(normalizeStoryGalleryConfig(data.gallery));
        }
      })
      .catch(() => { /* fallback to default */ })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const persistGallery = async (next: StoryGalleryConfig, successMsg: string) => {
    setSaving(true);
    try {
      const response = await fetch("/api/story-gallery", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ gallery: next }),
      });
      const data = await response.json().catch(() => ({})) as { gallery?: unknown; error?: string };
      if (!response.ok || !data.gallery) throw new Error(data.error || "保存失败，请重试");
      setGallery(normalizeStoryGalleryConfig(data.gallery));
      onNotice(successMsg);
    } catch (error) {
      onNotice(error instanceof Error ? error.message : "保存失败，请重试");
    } finally {
      setSaving(false);
    }
  };

  const uploadSingleFile = async (file: File): Promise<StoryPhotoItem> => {
    const form = new FormData();
    form.set("file", file);
    const response = await fetch("/api/story-gallery/upload", { method: "POST", body: form });
    const data = await response.json().catch(() => ({})) as { id?: string; url?: string; error?: string };
    if (!response.ok || !data.url) throw new Error(data.error || "图片上传失败");
    return { id: data.id || `story-${Date.now()}`, url: data.url };
  };

  const triggerFilePick = (multiple: boolean, handler: (files: FileList) => Promise<void>) => {
    const input = fileInputRef.current;
    if (!input) return;
    input.multiple = multiple;
    uploadHandlerRef.current = handler;
    input.click();
  };

  const replaceCover = (slot: "heroImage" | "chefPortrait") => {
    triggerFilePick(false, async (files) => {
      const file = files[0];
      if (!file) return;
      setSaving(true);
      try {
        const uploaded = await uploadSingleFile(file);
        const next: StoryGalleryConfig = {
          ...gallery,
          [slot]: { ...uploaded, objectPosition: slot === "heroImage" ? "center 24%" : "center 20%" },
        };
        await persistGallery(next, slot === "heroImage" ? "首页首图已更新" : "个人形象照已更新");
      } catch (error) {
        onNotice(error instanceof Error ? error.message : "上传失败");
        setSaving(false);
      }
    });
  };

  const applyPresetToSlot = (slot: "heroImage" | "chefPortrait", url: string, objectPosition?: string) => {
    const next: StoryGalleryConfig = {
      ...gallery,
      [slot]: { id: `${slot}-${Date.now()}`, url, ...(objectPosition ? { objectPosition } : {}) },
    };
    void persistGallery(next, slot === "heroImage" ? "首页首图已切换" : "个人形象照已切换");
  };

  const moveDeckItem = (deckKey: DeckKey, index: number, delta: number) => {
    const list = [...gallery[deckKey]];
    const target = index + delta;
    if (target < 0 || target >= list.length) return;
    [list[index], list[target]] = [list[target], list[index]];
    void persistGallery({ ...gallery, [deckKey]: list }, "轮播顺序已更新");
  };

  const removeDeckItem = (deckKey: DeckKey, index: number) => {
    if (gallery[deckKey].length <= 1) {
      onNotice("至少保留 1 张轮播照片");
      return;
    }
    const list = gallery[deckKey].filter((_, idx) => idx !== index);
    void persistGallery({ ...gallery, [deckKey]: list }, "已从轮播移除");
  };

  const replaceDeckItem = (deckKey: DeckKey, index: number) => {
    triggerFilePick(false, async (files) => {
      const file = files[0];
      if (!file) return;
      setSaving(true);
      try {
        const uploaded = await uploadSingleFile(file);
        const list = [...gallery[deckKey]];
        list[index] = uploaded;
        await persistGallery({ ...gallery, [deckKey]: list }, "轮播照片已替换");
      } catch (error) {
        onNotice(error instanceof Error ? error.message : "替换失败");
        setSaving(false);
      }
    });
  };

  const addUploadedToDeck = (deckKey: DeckKey) => {
    triggerFilePick(true, async (files) => {
      if (!files.length) return;
      setSaving(true);
      try {
        const added: StoryPhotoItem[] = [];
        for (const file of Array.from(files).slice(0, 8)) {
          added.push(await uploadSingleFile(file));
        }
        const nextList = [...added, ...gallery[deckKey]].slice(0, 24);
        await persistGallery({ ...gallery, [deckKey]: nextList }, `已新增 ${added.length} 张照片到轮播`);
      } catch (error) {
        onNotice(error instanceof Error ? error.message : "上传失败");
        setSaving(false);
      }
    });
  };

  const addDishPhotoToDeck = () => {
    if (!selectedDishUrl) return;
    const item: StoryPhotoItem = { id: `dish-${Date.now()}`, url: selectedDishUrl };
    const nextList = [item, ...gallery.dishDeck].slice(0, 24);
    setSelectedDishUrl("");
    void persistGallery({ ...gallery, dishDeck: nextList }, "已从菜品库加入轮播");
  };

  const resetAll = async () => {
    if (!window.confirm("恢复为默认的首图、形象照和轮播照片吗？")) return;
    setSaving(true);
    try {
      const response = await fetch("/api/story-gallery", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ reset: true }),
      });
      const data = await response.json().catch(() => ({})) as { gallery?: unknown; error?: string };
      if (!response.ok || !data.gallery) throw new Error(data.error || "恢复默认失败");
      setGallery(normalizeStoryGalleryConfig(data.gallery));
      onNotice("已恢复默认首页画廊");
    } catch (error) {
      onNotice(error instanceof Error ? error.message : "恢复默认失败");
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="story-gallery-workspace" aria-labelledby="story-gallery-title">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        style={{ display: "none" }}
        onChange={(event) => {
          const files = event.currentTarget.files;
          const handler = uploadHandlerRef.current;
          uploadHandlerRef.current = null;
          if (files && files.length > 0 && handler) {
            void handler(files);
          }
          event.currentTarget.value = "";
        }}
      />

      <section className="panel">
        <div className="panel-title">
          <div>
            <span>STORY GALLERY</span>
            <h2 id="story-gallery-title">首图与个人形象照</h2>
          </div>
          <div className="story-gallery-head-actions">
            <small>{loading ? "加载中…" : saving ? "正在同步…" : "修改后实时生效"}</small>
            <button type="button" className="quiet" disabled={saving} onClick={() => void resetAll()}>恢复默认</button>
          </div>
        </div>

        <div className="story-cover-grid">
          <div className="story-cover-slot">
            <div className="story-cover-thumb">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={gallery.heroImage.url} style={{ objectPosition: gallery.heroImage.objectPosition || "center 24%" }} alt="首页首图" />
            </div>
            <div className="story-cover-meta">
              <strong>首页首图</strong>
              <div className="story-cover-actions">
                <button type="button" className="primary-button" disabled={saving} onClick={() => replaceCover("heroImage")}>上传替换</button>
                <select
                  aria-label="快速切换首图"
                  value=""
                  disabled={saving}
                  onChange={(event) => {
                    const chosen = BUILTIN_STORY_PRESETS.find((item) => item.url === event.target.value);
                    if (chosen) applyPresetToSlot("heroImage", chosen.url, chosen.objectPosition);
                  }}
                >
                  <option value="">切换内置图…</option>
                  {BUILTIN_STORY_PRESETS.map((preset) => (
                    <option key={preset.url} value={preset.url}>{preset.label}</option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          <div className="story-cover-slot">
            <div className="story-cover-thumb">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={gallery.chefPortrait.url} style={{ objectPosition: gallery.chefPortrait.objectPosition || "center 20%" }} alt="主厨个人形象照" />
            </div>
            <div className="story-cover-meta">
              <strong>个人形象照</strong>
              <div className="story-cover-actions">
                <button type="button" className="primary-button" disabled={saving} onClick={() => replaceCover("chefPortrait")}>上传替换</button>
                <select
                  aria-label="快速切换形象照"
                  value=""
                  disabled={saving}
                  onChange={(event) => {
                    const chosen = BUILTIN_STORY_PRESETS.find((item) => item.url === event.target.value);
                    if (chosen) applyPresetToSlot("chefPortrait", chosen.url, chosen.objectPosition);
                  }}
                >
                  <option value="">切换内置图…</option>
                  {BUILTIN_STORY_PRESETS.map((preset) => (
                    <option key={preset.url} value={preset.url}>{preset.label}</option>
                  ))}
                </select>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="panel">
        <div className="panel-title">
          <div>
            <span>CHAPTER 02 · DISH CAROUSEL</span>
            <h2>第二章「厨房出品」轮播（{gallery.dishDeck.length} 张）</h2>
          </div>
          <div className="story-gallery-head-actions">
            {dishesWithPhoto.length > 0 && (
              <>
                <select
                  aria-label="从菜品库选择菜照"
                  value={selectedDishUrl}
                  disabled={saving}
                  onChange={(event) => setSelectedDishUrl(event.target.value)}
                >
                  <option value="">从菜品库选一道菜…</option>
                  {dishesWithPhoto.map((dish) => (
                    <option key={dish.id} value={dish.imageUrl}>{dish.name}</option>
                  ))}
                </select>
                <button type="button" className="quiet" disabled={!selectedDishUrl || saving} onClick={addDishPhotoToDeck}>＋ 加入轮播</button>
              </>
            )}
            <button type="button" className="primary-button" disabled={saving} onClick={() => addUploadedToDeck("dishDeck")}>＋ 上传新菜照</button>
          </div>
        </div>

        <div className="story-manager-grid">
          {gallery.dishDeck.map((item, idx) => (
            <article className="story-manager-card" key={`${item.id}-${idx}`}>
              <div className="story-manager-img">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={item.url} style={item.objectPosition ? { objectPosition: item.objectPosition } : undefined} alt="" loading="lazy" decoding="async" />
                <span>#{idx + 1}</span>
              </div>
              <div className="story-manager-actions">
                <div>
                  <button type="button" disabled={idx === 0 || saving} onClick={() => moveDeckItem("dishDeck", idx, -1)} aria-label="前移">←</button>
                  <button type="button" disabled={idx === gallery.dishDeck.length - 1 || saving} onClick={() => moveDeckItem("dishDeck", idx, 1)} aria-label="后移">→</button>
                </div>
                <div>
                  <button type="button" disabled={saving} onClick={() => replaceDeckItem("dishDeck", idx)}>替换</button>
                  <button type="button" className="danger" disabled={saving || gallery.dishDeck.length <= 1} onClick={() => removeDeckItem("dishDeck", idx)}>删</button>
                </div>
              </div>
            </article>
          ))}
        </div>
      </section>

      <section className="panel">
        <div className="panel-title">
          <div>
            <span>CHAPTER 03 · KITCHEN CAROUSEL</span>
            <h2>第三章「备菜与餐桌」轮播（{gallery.kitchenDeck.length} 张）</h2>
          </div>
          <div className="story-gallery-head-actions">
            <button type="button" className="primary-button" disabled={saving} onClick={() => addUploadedToDeck("kitchenDeck")}>＋ 上传新照片</button>
          </div>
        </div>

        <div className="story-manager-grid">
          {gallery.kitchenDeck.map((item, idx) => (
            <article className="story-manager-card" key={`${item.id}-${idx}`}>
              <div className="story-manager-img">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={item.url} style={item.objectPosition ? { objectPosition: item.objectPosition } : undefined} alt="" loading="lazy" decoding="async" />
                <span>#{idx + 1}</span>
              </div>
              <div className="story-manager-actions">
                <div>
                  <button type="button" disabled={idx === 0 || saving} onClick={() => moveDeckItem("kitchenDeck", idx, -1)} aria-label="前移">←</button>
                  <button type="button" disabled={idx === gallery.kitchenDeck.length - 1 || saving} onClick={() => moveDeckItem("kitchenDeck", idx, 1)} aria-label="后移">→</button>
                </div>
                <div>
                  <button type="button" disabled={saving} onClick={() => replaceDeckItem("kitchenDeck", idx)}>替换</button>
                  <button type="button" className="danger" disabled={saving || gallery.kitchenDeck.length <= 1} onClick={() => removeDeckItem("kitchenDeck", idx)}>删</button>
                </div>
              </div>
            </article>
          ))}
        </div>
      </section>
    </section>
  );
}
