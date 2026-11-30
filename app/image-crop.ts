import type { ImageCrop } from "./kitchen-types";

export const defaultImageCrop: ImageCrop = { x: 50, y: 50, zoom: 1 };

export function clamp(value: number, minimum: number, maximum: number) {
  return Math.min(maximum, Math.max(minimum, value));
}

export function parseImageCrop(value?: string): ImageCrop {
  if (value === "top") return { x: 50, y: 18, zoom: 1 };
  if (value === "bottom") return { x: 50, y: 82, zoom: 1 };
  if (!value || value === "center") return { ...defaultImageCrop };
  const [rawX, rawY, rawZoom] = value.split(":").map(Number);
  if (![rawX, rawY, rawZoom].every(Number.isFinite)) return { ...defaultImageCrop };
  return { x: clamp(rawX, 0, 100), y: clamp(rawY, 0, 100), zoom: clamp(rawZoom, .6, 2.2) };
}

export function serializeImageCrop(crop: ImageCrop) {
  return `${Math.round(crop.x)}:${Math.round(crop.y)}:${crop.zoom.toFixed(2)}`;
}

export function dishImageStyle(value?: string) {
  const crop = parseImageCrop(value);
  return {
    objectPosition: `${crop.x}% ${crop.y}%`,
    transform: `scale(${crop.zoom})`,
    transformOrigin: `${crop.x}% ${crop.y}%`,
  };
}

export function findSmartImageCrop(image: HTMLImageElement): ImageCrop {
  const canvas = document.createElement("canvas");
  const size = 96;
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return { ...defaultImageCrop, zoom: 1.06 };
  try {
    context.drawImage(image, 0, 0, size, size);
    const pixels = context.getImageData(0, 0, size, size).data;
    let weightedX = 0;
    let weightedY = 0;
    let total = 0;
    const luminanceAt = (x: number, y: number) => {
      const offset = (y * size + x) * 4;
      return pixels[offset] * .299 + pixels[offset + 1] * .587 + pixels[offset + 2] * .114;
    };
    for (let y = 2; y < size - 2; y += 2) {
      for (let x = 2; x < size - 2; x += 2) {
        const offset = (y * size + x) * 4;
        const red = pixels[offset];
        const green = pixels[offset + 1];
        const blue = pixels[offset + 2];
        const saturation = Math.max(red, green, blue) - Math.min(red, green, blue);
        const edge = Math.abs(luminanceAt(x + 2, y) - luminanceAt(x - 2, y)) + Math.abs(luminanceAt(x, y + 2) - luminanceAt(x, y - 2));
        const centerDistance = Math.hypot(x - size / 2, y - size / 2) / (size * .7);
        const centerPrior = Math.max(0, 1 - centerDistance) * 24;
        const score = Math.pow(Math.max(1, edge * 1.45 + saturation * .35 + centerPrior), 1.35);
        weightedX += x * score;
        weightedY += y * score;
        total += score;
      }
    }
    if (!total) return { ...defaultImageCrop, zoom: 1.06 };
    return {
      x: clamp(weightedX / total / (size - 1) * 100, 18, 82),
      y: clamp(weightedY / total / (size - 1) * 100, 16, 84),
      zoom: 1.06,
    };
  } catch {
    return { ...defaultImageCrop, zoom: 1.06 };
  }
}

export async function createCroppedCoverFile(image: HTMLImageElement, crop: ImageCrop, fileName: string) {
  const sourceWidth = image.naturalWidth;
  const sourceHeight = image.naturalHeight;
  if (!sourceWidth || !sourceHeight) throw new Error("照片还没有加载完成，请稍等一下再保存");
  const targetAspect = 1.48;
  const outputWidth = 1440;
  const outputHeight = Math.round(outputWidth / targetAspect);
  const canvas = document.createElement("canvas");
  canvas.width = outputWidth;
  canvas.height = outputHeight;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("当前浏览器无法裁切照片");
  context.fillStyle = "#f5f0e9";
  context.fillRect(0, 0, outputWidth, outputHeight);
  const backgroundScale = Math.max(outputWidth / sourceWidth, outputHeight / sourceHeight) * 1.1;
  const backgroundWidth = sourceWidth * backgroundScale;
  const backgroundHeight = sourceHeight * backgroundScale;
  context.save();
  context.filter = "blur(28px) saturate(.82)";
  context.globalAlpha = .78;
  context.drawImage(image, (outputWidth - backgroundWidth) / 2, (outputHeight - backgroundHeight) / 2, backgroundWidth, backgroundHeight);
  context.restore();
  context.fillStyle = "rgba(25,20,16,.12)";
  context.fillRect(0, 0, outputWidth, outputHeight);
  const baseScale = Math.max(outputWidth / sourceWidth, outputHeight / sourceHeight);
  const fittedWidth = sourceWidth * baseScale;
  const fittedHeight = sourceHeight * baseScale;
  const positionX = crop.x / 100;
  const positionY = crop.y / 100;
  const fittedLeft = positionX * (outputWidth - fittedWidth);
  const fittedTop = positionY * (outputHeight - fittedHeight);
  const originX = positionX * outputWidth;
  const originY = positionY * outputHeight;
  context.save();
  context.translate(originX, originY);
  context.scale(crop.zoom, crop.zoom);
  context.translate(-originX, -originY);
  context.drawImage(image, fittedLeft, fittedTop, fittedWidth, fittedHeight);
  context.restore();
  const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob((value) => value ? resolve(value) : reject(new Error("照片裁切失败")), "image/jpeg", .9));
  const safeName = fileName.replace(/\.[^.]+$/, "").replace(/[^\w\u4e00-\u9fff-]+/g, "-").slice(0, 50) || "dish-cover";
  return new File([blob], `${safeName}-cover.jpg`, { type: "image/jpeg", lastModified: Date.now() });
}
