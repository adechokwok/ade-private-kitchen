"use client";

import { statusLabel } from "../kitchen-helpers";
import type { Order } from "../kitchen-types";

export function DeleteOrderDialog({
  order,
  deleting,
  onClose,
  onConfirm,
}: {
  order: Order | null;
  deleting: boolean;
  onClose: () => void;
  onConfirm: (order: Order) => void;
}) {
  if (!order) return null;

  return (
    <div className="overlay checkout-overlay" onMouseDown={(event) => event.target === event.currentTarget && !deleting && onClose()}>
      <section className="checkout-card delete-order-dialog" role="dialog" aria-modal="true" aria-labelledby="delete-order-title">
        <button type="button" className="close" disabled={deleting} onClick={onClose} aria-label="关闭删除确认">×</button>
        <div className="delete-order-mark" aria-hidden="true">!</div>
        <span className="eyebrow">DELETE DINNER</span>
        <h2 id="delete-order-title">确定永久删除这场饭局？</h2>
        <p>“{order.customerName}” · {order.mealDate} · {statusLabel[order.status]}</p>
        <div className="delete-order-warning">删除后，朋友原来的进度链接也会失效，饭局记录无法恢复。</div>
        <div className="delete-order-confirm-actions">
          <button type="button" className="order-delete-cancel" disabled={deleting} onClick={onClose}>先保留</button>
          <button type="button" className="order-delete-confirm" disabled={deleting} onClick={() => onConfirm(order)}>
            {deleting ? "正在删除…" : "永久删除"}
          </button>
        </div>
      </section>
    </div>
  );
}
