"use client";

import Image from "next/image";

export function OrderSuccessDialog({
  open,
  progressUrl,
  onClose,
}: {
  open: boolean;
  progressUrl: string;
  onClose: () => void;
}) {
  if (!open || !progressUrl) return null;

  return (
    <div className="overlay checkout-overlay">
      <section className="checkout-card order-success-dialog" role="dialog" aria-modal="true" aria-label="点菜成功">
        <button type="button" className="close" onClick={onClose} aria-label="关闭">×</button>
        <div className="order-success-visual">
          <Image src="/chef-serving-wide.jpg" width={2200} height={1236} alt="阿德主厨端上为朋友认真准备的菜" />
          <span>THANK YOU FOR COMING</span>
        </div>
        <div className="order-success-mark" aria-hidden="true">✓</div>
        <span className="eyebrow">ORDER RECEIVED · 谢谢你来吃饭</span>
        <h2>谢谢你把这一顿，交给阿德。</h2>
        <p>你的点单已经稳稳送进厨房。从确认、买菜到开火，每一步都会在进度卡里告诉你。带着好胃口来，剩下的交给我。</p>
        <a className="primary-button" href={progressUrl}>查看实时厨房进度 <span>→</span></a>
        <button type="button" className="order-success-secondary" onClick={onClose}>继续看看菜单</button>
      </section>
    </div>
  );
}
