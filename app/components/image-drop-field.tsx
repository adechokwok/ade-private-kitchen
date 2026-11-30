"use client";

import { ChangeEvent, DragEvent as ReactDragEvent, type ReactNode, useRef, useState } from "react";

export const acceptedImageTypes = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);
export const acceptedImageInputTypes = "image/jpeg,image/png,image/webp,image/gif";
export const maximumImageBytes = 6 * 1024 * 1024;

export function ImageDropField({
  name,
  multiple = false,
  maximumFiles = 1,
  maximumTotalBytes = maximumImageBytes * maximumFiles,
  className,
  onChange,
  onNotice,
  children,
}: {
  name?: string;
  multiple?: boolean;
  maximumFiles?: number;
  maximumTotalBytes?: number;
  className: string;
  onChange?: (event: ChangeEvent<HTMLInputElement>) => void;
  onNotice: (message: string) => void;
  children: ReactNode;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragActive, setDragActive] = useState(false);

  const dropFiles = (event: ReactDragEvent<HTMLLabelElement>) => {
    event.preventDefault();
    event.stopPropagation();
    setDragActive(false);
    const dropped = Array.from(event.dataTransfer.files);
    if (!dropped.length) return;
    if (dropped.some((file) => !acceptedImageTypes.has(file.type))) {
      onNotice("照片仅支持 JPG、PNG、WebP 或 GIF 格式");
      return;
    }
    if (dropped.some((file) => file.size > maximumImageBytes)) {
      onNotice("每张照片请控制在 6MB 以内");
      return;
    }
    const selected = dropped.slice(0, multiple ? maximumFiles : 1);
    if (selected.reduce((total, file) => total + file.size, 0) > maximumTotalBytes) {
      onNotice(`这次选择的照片总大小请控制在 ${Math.round(maximumTotalBytes / 1024 / 1024)}MB 以内`);
      return;
    }
    const input = inputRef.current;
    if (!input) return;
    const transfer = new DataTransfer();
    selected.forEach((file) => transfer.items.add(file));
    input.files = transfer.files;
    input.dispatchEvent(new Event("change", { bubbles: true }));
    if (dropped.length > selected.length) onNotice(`一次最多上传 ${maximumFiles} 张，已保留前 ${selected.length} 张`);
  };

  return (
    <label
      className={`${className} image-drop-field${dragActive ? " is-dragging" : ""}`}
      onDragEnter={(event) => {
        if (!event.dataTransfer.types.includes("Files")) return;
        event.preventDefault();
        setDragActive(true);
      }}
      onDragOver={(event) => {
        if (!event.dataTransfer.types.includes("Files")) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = "copy";
        setDragActive(true);
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragActive(false);
      }}
      onDrop={dropFiles}
    >
      <input ref={inputRef} name={name} type="file" multiple={multiple} accept={acceptedImageInputTypes} onChange={onChange} />
      {children}
      {dragActive && <em className="image-drop-overlay">松开鼠标，照片就会放进这里</em>}
    </label>
  );
}
