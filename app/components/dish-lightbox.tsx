"use client";

import { useEffect } from "react";
import type { Dish } from "../menu";
import { dishImageStyle } from "../image-crop";

export function DishLightbox({
  dish,
  aspect,
  onClose,
}: {
  dish: Dish | null;
  aspect: number;
  onClose: () => void;
}) {
  useEffect(() => {
    if (!dish) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [dish, onClose]);

  if (!dish?.imageUrl) return null;

  return (
    <div className="dish-lightbox" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section className="dish-lightbox-card" role="dialog" aria-modal="true" aria-labelledby="dish-lightbox-title">
        <button type="button" className="dish-lightbox-close" autoFocus onClick={onClose} aria-label="关闭菜品大图">×</button>
        <div className="dish-lightbox-image" style={{ aspectRatio: aspect, width: `min(calc((100dvh - 160px) * ${aspect}), calc(100vw - 48px), 1080px)` }}>
          <img src={dish.imageUrl} style={dishImageStyle(dish.imagePosition)} alt={`${dish.name}大图`} />
        </div>
        <div className="dish-lightbox-copy">
          <span>{dish.category}</span>
          <h2 id="dish-lightbox-title">{dish.name}</h2>
          <p>{dish.slogan || dish.description}</p>
        </div>
      </section>
    </div>
  );
}
