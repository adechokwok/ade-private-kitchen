"use client";

import { statusLabel, statusUpdateActionLabel, statusUpdateNotes } from "../kitchen-helpers";
import type { Order, StatusUpdateDraft } from "../kitchen-types";

export function StatusUpdateDialog({
  draft,
  order,
  updating,
  onChangeNote,
  onClose,
  onSubmit,
}: {
  draft: StatusUpdateDraft | null;
  order: Order | null;
  updating: boolean;
  onChangeNote: (note: string) => void;
  onClose: () => void;
  onSubmit: () => void;
}) {
  if (!draft || !order) return null;

  return (
    <div className="overlay checkout-overlay chef-status-overlay" onMouseDown={(event) => event.target === event.currentTarget && !updating && onClose()}>
      <form className="checkout-card chef-status-dialog" onSubmit={(event) => { event.preventDefault(); onSubmit(); }}>
        <button type="button" className="close" disabled={updating} onClick={onClose} aria-label="关闭状态推送">×</button>
        <div className={`chef-status-mark chef-status-mark-${draft.status}`} aria-hidden="true">
          {draft.status === "done" ? "🔔" : draft.status === "cancelled" ? "⏸" : "→"}
        </div>
        <span className="eyebrow">KITCHEN UPDATE · 推送给朋友</span>
        <h2>{statusUpdateActionLabel[draft.status]}</h2>
        <p className="chef-status-recipient">{order.customerName} 的饭局 · {order.mealDate}</p>
        <div className="chef-status-transition">
          <span>{statusLabel[order.status]}</span>
          <b aria-hidden="true">→</b>
          <strong>{statusLabel[draft.status]}</strong>
        </div>
        {draft.status === "done" && (
          <div className="chef-status-warning">
            <b>这会向朋友端发送强提醒</b>
            <span>对方当前打开的进度页会立即弹出“开饭啦”提醒；饭局仍会保留，稍后再由你确认归档。</span>
          </div>
        )}
        <label className="chef-status-message">
          <div className="chef-status-message-head">
            <span>朋友端显示的提醒内容</span>
            <button type="button" disabled={updating} onClick={() => onChangeNote(statusUpdateNotes[draft.status] || "")}>恢复预设</button>
          </div>
          <textarea value={draft.note} maxLength={180} onChange={(event) => onChangeNote(event.target.value)} placeholder="写一句让朋友安心的话" />
        </label>
        <div className="chef-status-actions">
          <button type="button" className="quiet" disabled={updating} onClick={onClose}>先不推送</button>
          <button type="submit" disabled={updating}>{updating ? "正在发送…" : `${statusUpdateActionLabel[draft.status]}并推送`}</button>
        </div>
      </form>
    </div>
  );
}
