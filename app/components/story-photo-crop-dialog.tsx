"use client";

import { PointerEvent as ReactPointerEvent, WheelEvent as ReactWheelEvent, useEffect, useMemo, useRef, useState } from "react";

const FRAME_W = 280;
const FRAME_H = 350; // exact 4:5 portrait ratio
const OUTPUT_W = 1080;
const OUTPUT_H = 1350;
const MIN_ZOOM = 1;
const MAX_ZOOM = 3;

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("无法读取这张图片，请换一张 JPG/PNG 照片"));
    img.src = src;
  });
}

async function renderCroppedJpeg(
  img: HTMLImageElement,
  zoom: number,
  offsetX: number,
  offsetY: number,
  fileName: string,
): Promise<File> {
  const nw = img.naturalWidth;
  const nh = img.naturalHeight;
  if (!nw || !nh) throw new Error("照片尚未加载完成");

  const coverScale = Math.max(FRAME_W / nw, FRAME_H / nh);
  const dispW = nw * coverScale * zoom;
  const dispH = nh * coverScale * zoom;
  const exportScale = OUTPUT_W / FRAME_W;

  const canvas = document.createElement("canvas");
  canvas.width = OUTPUT_W;
  canvas.height = OUTPUT_H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("当前浏览器不支持照片裁剪");

  ctx.fillStyle = "#f6f0e6";
  ctx.fillRect(0, 0, OUTPUT_W, OUTPUT_H);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";

  const drawW = dispW * exportScale;
  const drawH = dispH * exportScale;
  const drawX = OUTPUT_W / 2 - drawW / 2 + offsetX * exportScale;
  const drawY = OUTPUT_H / 2 - drawH / 2 + offsetY * exportScale;
  ctx.drawImage(img, drawX, drawY, drawW, drawH);

  const toBlob = (quality: number) =>
    new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("照片压缩失败"))), "image/jpeg", quality);
    });

  let blob = await toBlob(0.86);
  if (blob.size > 650 * 1024) {
    blob = await toBlob(0.76);
  }
  const safeBase = fileName.replace(/\.[^.]+$/, "").replace(/[^\w\u4e00-\u9fff-]+/g, "-").slice(0, 40) || "story-photo";
  return new File([blob], `${safeBase}.jpg`, { type: "image/jpeg", lastModified: Date.now() });
}

export async function autoCropImageTo4x5File(file: File): Promise<File> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await loadImageElement(objectUrl);
    return await renderCroppedJpeg(img, 1, 0, 0, file.name);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function StoryPhotoCropDialog({
  file,
  title,
  queueLabel,
  busy,
  onCancel,
  onConfirm,
  onAutoRest,
}: {
  file: File;
  title: string;
  queueLabel?: string;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: (croppedFile: File) => void;
  onAutoRest?: () => void;
}) {
  const imgRef = useRef<HTMLImageElement | null>(null);
  const dragRef = useRef<
    | { kind: "pan"; pointerId: number; startX: number; startY: number; baseX: number; baseY: number }
    | { kind: "corner"; pointerId: number; signX: number; signY: number; startX: number; startY: number; baseZoom: number }
    | null
  >(null);

  const objectUrl = useMemo(() => URL.createObjectURL(file), [file]);
  useEffect(() => () => URL.revokeObjectURL(objectUrl), [objectUrl]);

  const [natural, setNatural] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [exporting, setExporting] = useState(false);
  const [loadError, setLoadError] = useState("");

  const metrics = useMemo(() => {
    if (!natural.w || !natural.h) {
      return { dispW: FRAME_W, dispH: FRAME_H, maxX: 0, maxY: 0 };
    }
    const coverScale = Math.max(FRAME_W / natural.w, FRAME_H / natural.h);
    const dispW = natural.w * coverScale * zoom;
    const dispH = natural.h * coverScale * zoom;
    return {
      dispW,
      dispH,
      maxX: Math.max(0, (dispW - FRAME_W) / 2),
      maxY: Math.max(0, (dispH - FRAME_H) / 2),
    };
  }, [natural.w, natural.h, zoom]);

  const clampOffset = (x: number, y: number, targetZoom = zoom) => {
    if (!natural.w || !natural.h) return { x: 0, y: 0 };
    const coverScale = Math.max(FRAME_W / natural.w, FRAME_H / natural.h);
    const maxX = Math.max(0, (natural.w * coverScale * targetZoom - FRAME_W) / 2);
    const maxY = Math.max(0, (natural.h * coverScale * targetZoom - FRAME_H) / 2);
    return { x: clamp(x, -maxX, maxX), y: clamp(y, -maxY, maxY) };
  };

  const applyZoom = (nextZoomRaw: number) => {
    const nextZoom = clamp(nextZoomRaw, MIN_ZOOM, MAX_ZOOM);
    setZoom(nextZoom);
    setOffset((cur) => clampOffset(cur.x, cur.y, nextZoom));
  };

  const onStagePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (dragRef.current) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = {
      kind: "pan",
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      baseX: offset.x,
      baseY: offset.y,
    };
  };

  const handleCornerPointerDown = (event: ReactPointerEvent<HTMLButtonElement>, signX: number, signY: number) => {
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = {
      kind: "corner",
      pointerId: event.pointerId,
      signX,
      signY,
      startX: event.clientX,
      startY: event.clientY,
      baseZoom: zoom,
    };
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    if (drag.kind === "pan") {
      const nextX = drag.baseX + (event.clientX - drag.startX);
      const nextY = drag.baseY + (event.clientY - drag.startY);
      setOffset(clampOffset(nextX, nextY));
    } else {
      const dx = (event.clientX - drag.startX) * drag.signX;
      const dy = (event.clientY - drag.startY) * drag.signY;
      // Pulling a corner outward zooms in; pulling inward zooms out (keeps 4:5 ratio locked)
      const delta = (dx + dy) / 140;
      applyZoom(drag.baseZoom + delta);
    }
  };

  const onPointerUp = (event: ReactPointerEvent<HTMLElement>) => {
    if (dragRef.current?.pointerId === event.pointerId) {
      dragRef.current = null;
    }
  };

  const onWheel = (event: ReactWheelEvent<HTMLDivElement>) => {
    event.preventDefault();
    applyZoom(zoom - event.deltaY * 0.0015);
  };

  const handleConfirm = async () => {
    if (!imgRef.current || exporting || busy || loadError) return;
    setExporting(true);
    try {
      const cropped = await renderCroppedJpeg(imgRef.current, zoom, offset.x, offset.y, file.name);
      onConfirm(cropped);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "裁剪失败，请重试");
      setExporting(false);
    }
  };

  return (
    <div className="overlay story-crop-overlay" role="dialog" aria-modal="true" aria-label={title}>
      <div className="story-crop-card">
        <button type="button" className="close" disabled={exporting || busy} onClick={onCancel} aria-label="取消裁剪">×</button>
        <div className="story-crop-head">
          <span className="eyebrow">CROP · 4 : 5</span>
          <h3>{title}{queueLabel ? `（${queueLabel}）` : ""}</h3>
        </div>

        <div
          className="story-crop-stage"
          style={{ width: FRAME_W, height: FRAME_H }}
          onPointerDown={onStagePointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onWheel={onWheel}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            ref={imgRef}
            src={objectUrl}
            alt="裁剪预览"
            draggable={false}
            onLoad={(event) => {
              const target = event.currentTarget;
              setNatural({ w: target.naturalWidth, h: target.naturalHeight });
              setZoom(1);
              setOffset({ x: 0, y: 0 });
              setLoadError("");
            }}
            onError={() => setLoadError("无法读取这张照片，请换一张 JPG/PNG 格式的图片")}
            style={{
              width: metrics.dispW,
              height: metrics.dispH,
              transform: `translate(-50%, -50%) translate(${offset.x.toFixed(1)}px, ${offset.y.toFixed(1)}px)`,
            }}
          />
          <div className="story-crop-grid" aria-hidden="true">
            <i className="v1" /><i className="v2" /><i className="h1" /><i className="h2" />
          </div>
          <button
            type="button"
            className="story-crop-handle nw"
            aria-label="左上角缩放"
            onPointerDown={(event) => handleCornerPointerDown(event, -1, -1)}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
          />
          <button
            type="button"
            className="story-crop-handle ne"
            aria-label="右上角缩放"
            onPointerDown={(event) => handleCornerPointerDown(event, 1, -1)}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
          />
          <button
            type="button"
            className="story-crop-handle sw"
            aria-label="左下角缩放"
            onPointerDown={(event) => handleCornerPointerDown(event, -1, 1)}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
          />
          <button
            type="button"
            className="story-crop-handle se"
            aria-label="右下角缩放"
            onPointerDown={(event) => handleCornerPointerDown(event, 1, 1)}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
          />
        </div>

        {loadError && <p className="story-crop-error">{loadError}</p>}

        <div className="story-crop-controls">
          <label>
            <span>缩放 {Math.round(zoom * 100)}%</span>
            <input
              type="range"
              min={MIN_ZOOM}
              max={MAX_ZOOM}
              step={0.02}
              value={zoom}
              onChange={(event) => applyZoom(Number(event.target.value))}
            />
          </label>
          <button
            type="button"
            className="quiet"
            onClick={() => {
              setZoom(1);
              setOffset({ x: 0, y: 0 });
            }}
          >
            居中复原
          </button>
        </div>

        <div className="story-crop-actions">
          <button type="button" className="primary-button" disabled={exporting || busy || Boolean(loadError) || !natural.w} onClick={() => void handleConfirm()}>
            {exporting || busy ? "正在裁剪并上传…" : "确认裁剪并上传"} →
          </button>
          {onAutoRest && (
            <button type="button" className="quiet" disabled={exporting || busy} onClick={onAutoRest}>
              其余照片自动居中裁剪上传
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
