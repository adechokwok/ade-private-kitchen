"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import {
  DEFAULT_STORY_GALLERY,
  normalizeStoryGalleryConfig,
  type StoryGalleryConfig,
  type StoryPhotoItem,
} from "../story-gallery";

type StoryTone = "tone-paper" | "tone-linen" | "tone-sand" | "tone-cream";

function IosPhotoDeck({ photos }: { photos: StoryPhotoItem[] }) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const cardRefs = useRef<Array<HTMLDivElement | null>>([]);
  const draggedRef = useRef(false);
  const [activeIdx, setActiveIdx] = useState(0);

  useEffect(() => {
    const track = trackRef.current;
    if (!track) return;

    let rafId: number | null = null;

    const updateDeck = () => {
      const trackRect = track.getBoundingClientRect();
      const centerX = trackRect.left + trackRect.width / 2;
      const firstCard = cardRefs.current[0];
      const cardStep = firstCard?.offsetWidth || 244;

      let closestIdx = 0;
      let closestAbs = Infinity;

      cardRefs.current.forEach((card, idx) => {
        if (!card) return;
        const rect = card.getBoundingClientRect();
        const cardCenter = rect.left + rect.width / 2;
        const absDist = Math.abs((cardCenter - centerX) / cardStep);
        if (absDist < closestAbs) {
          closestAbs = absDist;
          closestIdx = idx;
        }
        const scale = Math.max(0.78, 1 - absDist * 0.13);
        const brightness = Math.max(0.74, 1 - absDist * 0.14);
        const translateY = Math.min(absDist * 6, 12);
        const zIndex = 30 - Math.round(absDist * 6);
        card.style.transform = `scale(${scale.toFixed(3)}) translateY(${translateY.toFixed(1)}px)`;
        card.style.filter = `brightness(${brightness.toFixed(3)})`;
        card.style.zIndex = String(zIndex);
      });

      setActiveIdx(closestIdx);
    };

    const scheduleUpdate = () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(updateDeck);
    };

    let isDown = false;
    let startX = 0;
    let startScroll = 0;

    const onMouseDown = (e: MouseEvent) => {
      isDown = true;
      draggedRef.current = false;
      startX = e.pageX;
      startScroll = track.scrollLeft;
    };
    const onMouseUp = () => {
      isDown = false;
    };
    const onMouseMove = (e: MouseEvent) => {
      if (!isDown) return;
      const dx = e.pageX - startX;
      if (Math.abs(dx) > 6) draggedRef.current = true;
      e.preventDefault();
      track.scrollLeft = startScroll - dx * 1.4;
    };

    cardRefs.current = cardRefs.current.slice(0, photos.length);
    updateDeck();
    track.addEventListener("scroll", scheduleUpdate, { passive: true });
    window.addEventListener("resize", scheduleUpdate, { passive: true });
    track.addEventListener("mousedown", onMouseDown);
    window.addEventListener("mouseup", onMouseUp);
    track.addEventListener("mousemove", onMouseMove);

    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      track.removeEventListener("scroll", scheduleUpdate);
      window.removeEventListener("resize", scheduleUpdate);
      track.removeEventListener("mousedown", onMouseDown);
      window.removeEventListener("mouseup", onMouseUp);
      track.removeEventListener("mousemove", onMouseMove);
    };
  }, [photos]);

  return (
    <div className="story-deck-block">
      <div ref={trackRef} className="story-deck-track">
        {photos.map((photo, idx) => (
          <div
            key={`${photo.id}-${idx}`}
            ref={(el) => {
              cardRefs.current[idx] = el;
            }}
            className="story-deck-card"
            onClick={(e) => {
              if (draggedRef.current) {
                draggedRef.current = false;
                return;
              }
              e.currentTarget.scrollIntoView({
                behavior: "smooth",
                inline: "center",
                block: "nearest",
              });
            }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={photo.url}
              alt=""
              style={photo.objectPosition ? { objectPosition: photo.objectPosition } : undefined}
              loading={idx < 2 ? "eager" : "lazy"}
              decoding="async"
              draggable={false}
            />
          </div>
        ))}
      </div>
      <div className="story-deck-dots" aria-hidden="true">
        {photos.map((photo, idx) => (
          <span key={`${photo.id}-${idx}`} className={idx === activeIdx ? "active" : undefined} />
        ))}
      </div>
    </div>
  );
}

export function StoryHome({
  kitchenOpen,
  inviteBanner,
  onStartOrdering,
  onLogoTap,
}: {
  kitchenOpen: boolean;
  inviteBanner?: string;
  onStartOrdering: () => void;
  onLogoTap?: () => void;
}) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const heroBgRef = useRef<HTMLImageElement | null>(null);
  const heroBtnRef = useRef<HTMLButtonElement | null>(null);

  const [gallery, setGallery] = useState<StoryGalleryConfig>(DEFAULT_STORY_GALLERY);
  const [tone, setTone] = useState<StoryTone>("tone-paper");
  const [overHero, setOverHero] = useState(true);
  const [showTopCta, setShowTopCta] = useState(false);

  const ctaLabel = kitchenOpen ? "开始点菜" : "翻看菜单";
  const scrollToStoryStart = () => {
    const target = rootRef.current?.querySelector<HTMLElement>("#story-about");
    target?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  useEffect(() => {
    let active = true;
    fetch("/api/story-gallery", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { gallery?: unknown } | null) => {
        if (active && data?.gallery) {
          setGallery(normalizeStoryGalleryConfig(data.gallery));
        }
      })
      .catch(() => { /* keep default gallery */ });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let rafId: number | null = null;

    const updateMotion = () => {
      const root = rootRef.current;
      if (!root) return;
      const vh = window.innerHeight || 800;
      const vw = window.innerWidth || 390;
      const isDesktop = vw >= 900;
      const scrollY = window.scrollY;

      setOverHero(!isDesktop && scrollY < 320);

      if (heroBtnRef.current) {
        const btnRect = heroBtnRef.current.getBoundingClientRect();
        setShowTopCta(btnRect.bottom < 64);
      }

      if (heroBgRef.current) {
        if (!isDesktop) {
          const scale = 1.03 + Math.min(scrollY / 1600, 0.14);
          heroBgRef.current.style.transform = `scale(${scale.toFixed(3)}) translateY(${Math.min(scrollY * 0.14, 70).toFixed(1)}px)`;
        } else {
          heroBgRef.current.style.transform = "none";
        }
      }

      const sections = root.querySelectorAll<HTMLElement>("[data-story-tone]");
      let nextTone: StoryTone = "tone-paper";
      sections.forEach((sec) => {
        const rect = sec.getBoundingClientRect();
        if (rect.top <= vh * 0.48) {
          const value = sec.dataset.storyTone as StoryTone | undefined;
          if (value) nextTone = value;
        }
      });
      setTone(nextTone);

      root.querySelectorAll<HTMLElement>(".story-read-line").forEach((line) => {
        const rect = line.getBoundingClientRect();
        const centerY = rect.top + rect.height / 2;
        const inBand = centerY > vh * 0.22 && centerY < vh * 0.78;
        const passed = centerY <= vh * 0.22;
        line.classList.toggle("is-focus", inBand);
        line.classList.toggle("is-read", passed);
      });

      const vpMid = vh * 0.5;
      root.querySelectorAll<HTMLElement>(".story-chef-portrait").forEach((card) => {
        const rect = card.getBoundingClientRect();
        const cardCenter = rect.top + rect.height / 2;
        const distNorm = Math.min(1, Math.abs(cardCenter - vpMid) / (vh * 0.72));
        const closeness = 1 - distNorm;
        const scale = 0.93 + closeness * 0.08;
        card.style.transform = `scale(${scale.toFixed(3)})`;
        card.style.opacity = (0.72 + closeness * 0.28).toFixed(3);
      });

      root.querySelectorAll<HTMLElement>(".story-pillar-item").forEach((item) => {
        const rect = item.getBoundingClientRect();
        const itemCenter = rect.top + rect.height / 2;
        const distNorm = Math.min(1, Math.abs(itemCenter - vpMid) / (vh * 0.72));
        const closeness = 1 - distNorm;
        const scale = 0.94 + closeness * 0.06;
        item.style.transform = `scale(${scale.toFixed(3)})`;
        item.style.opacity = (0.5 + closeness * 0.5).toFixed(3);
      });
    };

    const onScroll = () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(updateMotion);
    };

    updateMotion();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll, { passive: true });
    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, []);

  return (
    <div ref={rootRef} className={`story-home ${tone}`}>
      <header className={`story-topbar${overHero ? " over-hero" : ""}`}>
        <button type="button" className="story-brand-mark" onClick={onLogoTap} aria-label="阿德小厨房">
          <span>阿德小厨房</span>
          <small>ADE KITCHEN</small>
        </button>
        <button
          type="button"
          className={`story-top-cta${showTopCta ? " visible" : ""}`}
          onClick={onStartOrdering}
          tabIndex={showTopCta ? 0 : -1}
          aria-hidden={!showTopCta}
        >
          {ctaLabel} →
        </button>
      </header>

      {/* Hero Screen */}
      <section className="story-hero-screen" data-story-tone="tone-paper">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          ref={heroBgRef}
          className="story-hero-bg"
          src={gallery.heroImage.url}
          style={{ objectPosition: gallery.heroImage.objectPosition || "center 24%" }}
          alt="阿德小厨房"
        />
        <div className="story-hero-scrim" aria-hidden="true" />
        <div className="story-hero-content">
          {inviteBanner && <div className="story-invite-pill">✦ {inviteBanner}</div>}
          {!kitchenOpen && <div className="story-closed-pill">今日歇灶 · 菜单照常翻阅</div>}
          <h1 className="story-hero-title">
            今晚不讲客套，
            <br />
            只讲火候。
          </h1>
          <p className="story-hero-sub">
            一张没有招牌的自家餐桌，
            <br />
            由一个爱做饭的广东人掌勺，
            <br />
            只招待今晚推门而入的自己人。
          </p>
          <div className="story-hero-dual-actions">
            <button type="button" className="story-secondary-cta" onClick={scrollToStoryStart}>
              看厨房故事 ↓
            </button>
            <button ref={heroBtnRef} type="button" className="story-primary-cta" onClick={onStartOrdering}>
              {ctaLabel} <span>→</span>
            </button>
          </div>
        </div>
      </section>

      {/* 01 · 关于我 */}
      <section className="story-section" id="story-about" data-story-tone="tone-paper">
        <div className="story-inner">
          <div>
            <span className="story-chapter-no">01 · 关于我</span>
            <h2 className="story-chapter-title">我是阿德，来自广东。</h2>
          </div>

          <div className="story-reading-essay">
            <p className="story-read-line">我不是专业厨师，只是打心底爱给别人做饭。</p>
          </div>

          <div className="story-chef-portrait">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={gallery.chefPortrait.url}
              style={{ objectPosition: gallery.chefPortrait.objectPosition || "center 20%" }}
              alt="主厨阿德"
              loading="lazy"
              decoding="async"
            />
          </div>

          <div className="story-reading-essay">
            <p className="story-read-line">从小在家里看长辈挑菜、煲汤，总觉得请人吃一顿热乎饭，比什么客套话都实在。</p>
            <p className="story-read-line">这些年最大的长进，大概是终于沉得住气了。能蹲在厨房给几十颗小番茄耐心剥皮，也学会了把大红袍花椒小火慢慢焙出油，再现磨当佐料。</p>
            <p className="story-read-line">所以菜上得可能不算快，但尽可能对得起你的时间和你的胃。</p>
            <p className="story-read-line">先喝口茶，热菜马上来。</p>
          </div>
        </div>
      </section>

      {/* 02 · 这间厨房的起点 */}
      <section className="story-section" data-story-tone="tone-linen">
        <div className="story-inner">
          <div>
            <span className="story-chapter-no">02 · 这间厨房的起点</span>
            <h2 className="story-chapter-title">灶台不大，但够热闹。</h2>
          </div>

          <div className="story-reading-essay">
            <p className="story-read-line">这间厨房的起点，是当年一盘被朋友抢光的可乐鸡翅。被夸上头了，这些年一发不可收拾，硬生生攒出了一百多道菜，干脆把锅支起来。</p>
            <p className="story-read-line">没别的想法，给熟悉的朋友一个能聊聊天的地儿，也给我认识新的朋友留条路子。</p>
            <p className="story-read-line">做菜水平有限，还是以粤式家常菜为主，所以川菜全靠感觉，出锅得麻烦你帮我尝尝味。</p>
            <p className="story-read-line">偶尔在外面吃到惊艳的馆子，回来也手痒想复刻两道。</p>
            <p className="story-read-line">话先说在前头：窃菜不能算偷，做饭人的事，能算偷么。</p>
          </div>

          <IosPhotoDeck photos={gallery.dishDeck} />
        </div>
      </section>

      {/* 03 · 当季和新鲜 */}
      <section className="story-section" data-story-tone="tone-sand">
        <div className="story-inner">
          <div>
            <span className="story-chapter-no">03 · 当季和新鲜</span>
            <h2 className="story-chapter-title">应季而食，吃个鲜字。</h2>
          </div>

          <div className="story-reading-essay">
            <p className="story-read-line">广东人做饭，讲究个“当季”和“新鲜”。</p>
            <p className="story-read-line">菜基本都是当天现买，去菜市场转一圈，看看今天哪个摊位的货最拿得出手。</p>
            <p className="story-read-line">要是遇上某样食材当天成色不好，可能你想吃的菜我只能忍痛划掉了。不过没事，咱们留到下次。</p>
            <p className="story-read-line">至于油盐酱醋这些打底的佐料，都是我自己用顺手的牌子，毕竟收工后我自己也是吃锅里剩下的那口。</p>
          </div>

          <IosPhotoDeck photos={gallery.kitchenDeck} />
        </div>
      </section>

      {/* 04 · 今晚怎么点 */}
      <section className="story-section" data-story-tone="tone-cream">
        <div className="story-inner">
          <div>
            <span className="story-chapter-no">04 · 今晚怎么点</span>
            <h2 className="story-chapter-title">
              想吃什么只管勾，
              <br />
              别的交给我。
            </h2>
          </div>

          <div className="story-pillar-list">
            <div className="story-pillar-item">
              <strong>不用客气，照着口味选</strong>
              <span>辣不辣、有没有海鲜牛羊和酒都标好了。有忌口直接写备注，别不好意思。</span>
            </div>
            <div className="story-pillar-item">
              <strong>人多就发链接一起点</strong>
              <span>把链接甩给同桌朋友，大家各自勾想吃的，凑出今晚这一桌。</span>
            </div>
            <div className="story-pillar-item">
              <strong>提交完就等开饭</strong>
              <span>我收到单子就去备菜，快出锅了喊你们洗手准备动筷。</span>
            </div>
          </div>
        </div>
      </section>

      <footer className="story-footer">
        <span>阿德小厨房 · 只招待推门而入的自己人</span>
        <Link href="/chef">主厨工作台</Link>
      </footer>
    </div>
  );
}
