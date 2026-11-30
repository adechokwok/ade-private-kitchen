"use client";

import type { DinnerInvite } from "../kitchen-types";

export function InviteQrDialog({
  invite,
  dataUrl,
  generating,
  sharing,
  onClose,
  onDownload,
  onShare,
}: {
  invite: DinnerInvite | null;
  dataUrl: string;
  generating: boolean;
  sharing: boolean;
  onClose: () => void;
  onDownload: () => void;
  onShare: () => void;
}) {
  if (!invite) return null;

  return (
    <div className="overlay checkout-overlay invite-qr-overlay" onMouseDown={(event) => event.target === event.currentTarget && !sharing && onClose()}>
      <section className="checkout-card invite-qr-dialog" role="dialog" aria-modal="true" aria-labelledby="invite-qr-title">
        <button type="button" className="close" disabled={sharing} onClick={onClose} aria-label="关闭二维码">×</button>
        <span className="eyebrow">SCAN TO JOIN · 分享饭局</span>
        <h2 id="invite-qr-title">{invite.title}</h2>
        <p>朋友扫码即可进入同一张点菜单。二维码只在当前浏览器生成，不会上传到服务器。</p>
        <div className="invite-qr-frame">
          {generating
            ? <span className="invite-qr-loading">正在生成二维码…</span>
            : dataUrl
              ? <img src={dataUrl} alt={`${invite.title}邀请二维码`} />
              : <span className="invite-qr-loading">二维码暂时不可用</span>}
        </div>
        <div className="invite-qr-actions">
          <button type="button" className="primary-button" disabled={!dataUrl || generating} onClick={onDownload}>
            保存二维码图片 <span>↓</span>
          </button>
          <button type="button" className="invite-qr-share" disabled={!dataUrl || generating || sharing} onClick={onShare}>
            {sharing ? "正在打开分享…" : "分享二维码"}
          </button>
        </div>
      </section>
    </div>
  );
}
