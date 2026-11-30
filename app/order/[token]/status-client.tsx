"use client";

import { ArchiveCardArc, ArchiveSideNotes, MenuCardCourses } from "../../components/menu-card-content";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { activeGuestOrderStorageKey } from "../../order-memory";
import { prepareMenuArtworkForExport } from "../../menu-export";
import { menuFontCss, type MenuFont } from "../../menu-fonts-shared";

const stages = [
  { id: "new", label: "点单送达", note: "阿德已经收到你的心愿" },
  { id: "confirmed", label: "饭局确认", note: "日期和菜单已经留好" },
  { id: "shopping", label: "正在买菜", note: "新鲜食材正在赶来" },
  { id: "preparing", label: "厨房开火", note: "锅里已经热闹起来了" },
  { id: "done", label: "开饭啦", note: "请带着好胃口来" },
] as const;

const statusNotices: Record<string, { mark: string; title: string; description: string; action: string }> = {
  confirmed: { mark: "🥰", title: "饭局确认好啦", description: "主厨已经接下这顿饭，会按约定认真准备。", action: "知道啦" },
  shopping: { mark: "🛒", title: "正在为你买菜", description: "新鲜食材正在赶来，带着好胃口等一等。", action: "收到" },
  preparing: { mark: "🔥", title: "厨房已经开火", description: "锅里开始热闹起来，香味正在慢慢靠近。", action: "好期待" },
  done: { mark: "😋", title: "开饭啦！", description: "菜已经准备好了，快来吃饭，别让热气等太久。", action: "马上来吃" },
  cancelled: { mark: "🥺", title: "这场饭局先暂停", description: "计划有一点变化，等下次再重新约一顿好饭。", action: "我知道了" },
};

type StatusData = {
  order: { customerName: string; mealDate: string; guestCount: number; status: string; progressNote: string; statusUpdatedAt: string; statusReadAt: string; dishesUpdatedAt: string; publishedMenuUpdatedAt: string; menuReadAt: string; archivedAt: string; publishedMenu?: { title: string; date: string; time?: string; message: string; template: string; templateName: string; subtitle: string; occasion: string; fontId?: string; showDescriptions?: boolean; guestCount?: number; chefCredit?: string; courses: Array<{ id: string; label: string; english: string; dishes: Array<{ name: string; description: string }> }> } | null; dishSnapshot: Array<{ name: string }> };
  invite?: { token: string; title: string; message: string; theme: string } | null;
  journal?: { title: string; note: string; imageUrls: string[] } | null;
};
type PendingReadReceipt = { action: "read-status" | "read-menu"; updateKey: string };

export default function OrderStatusClient({ token }: { token: string }) {
  const etagRef = useRef("");
  const publishedMenuRef = useRef<HTMLElement>(null);
  const [data, setData] = useState<StatusData | null>(null);
  const [menuFonts, setMenuFonts] = useState<MenuFont[]>([]);
  const [error, setError] = useState("");
  const [orderGone, setOrderGone] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [menuSaving, setMenuSaving] = useState(false);
  const [menuSaveNotice, setMenuSaveNotice] = useState("");
  const [exportedMenuImageUrl, setExportedMenuImageUrl] = useState("");
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [readSyncError, setReadSyncError] = useState("");
  const [pendingRead, setPendingRead] = useState<PendingReadReceipt[]>(() => {
    if (typeof window === "undefined") return [];
    try { return JSON.parse(localStorage.getItem("ade-receipts:" + token) || "[]"); } catch { return []; }
  });
  const [dismissedUpdate, setDismissedUpdate] = useState(() => {
    if (typeof window === "undefined") return "";
    try { return window.localStorage.getItem(`ade-order-update:${token}`) || ""; } catch { return ""; }
  });
  const [dismissedMenuUpdate, setDismissedMenuUpdate] = useState(() => {
    if (typeof window === "undefined") return "";
    try { return window.localStorage.getItem(`ade-order-menu-update:${token}`) || ""; } catch { return ""; }
  });

  useEffect(() => {
    let active = true;
    void fetch("/api/menu-fonts", { cache: "no-store" }).then((response) => response.json()).then((payload: { fonts?: MenuFont[] }) => {
      if (active && payload.fonts) setMenuFonts(payload.fonts);
    }).catch(() => {});
    return () => { active = false; };
  }, []);

  const load = useCallback(async () => {
    setRefreshing(true);
    try {
      const response = await fetch(`/api/order-status/${token}`, { cache: "no-store", headers: etagRef.current ? { "if-none-match": etagRef.current } : {} });
      if (response.status === 304) { setUpdatedAt(new Date()); setError(""); return; }
      if (response.status === 404) {
        setOrderGone(true);
        try { window.localStorage.removeItem(activeGuestOrderStorageKey); } catch { /* ignore */ }
        setError("这场饭局记录已经结束或被主厨移除，欢迎回到首页重新点菜。");
        return;
      }
      const payload = await response.json() as StatusData & { error?: string };
      if (!response.ok) throw new Error(payload.error || "进度加载失败");
      setOrderGone(false);
      setData(payload);
      etagRef.current = response.headers.get("etag") || "";
      setUpdatedAt(new Date());
      setError("");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "进度加载失败");
    } finally {
      setRefreshing(false);
    }
  }, [token]);

  const sendReadReceipt = useCallback(async (receipt: PendingReadReceipt) => {
    const response = await fetch(`/api/order-status/${token}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(receipt) });
    if (!response.ok && response.status !== 409) throw new Error("read receipt failed");
  }, [token]);

  useEffect(() => {
    if (orderGone) return;
    const initialLoad = window.setTimeout(() => void load(), 0);
    const refresh = () => { if (document.visibilityState === "visible") void load(); };
    const timer = window.setInterval(refresh, 30000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearTimeout(initialLoad);
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [load, orderGone]);

  useEffect(() => {
    try { localStorage.setItem("ade-receipts:" + token, JSON.stringify(pendingRead)); } catch { /* retry in memory */ }
    if (!pendingRead.length) return;
    let active = true;
    let running = false;
    const retry = async () => {
      if (running) return;
      running = true;
      try {
        for (const receipt of pendingRead) {
          await sendReadReceipt(receipt);
          if (active) setPendingRead(current => current.filter(item => item.action !== receipt.action || item.updateKey !== receipt.updateKey));
        }
        if (active) setReadSyncError("");
      } catch { if (active) setReadSyncError("已在本机确认，正在等待网络恢复后同步给主厨。"); }
      finally { running = false; }
    };
    const initial = window.setTimeout(() => void retry(), 0);
    const timer = window.setInterval(() => void retry(), 15000);
    window.addEventListener("online", retry);
    return () => { active = false; window.clearTimeout(initial); window.clearInterval(timer); window.removeEventListener("online", retry); };
  }, [pendingRead, sendReadReceipt, token]);

  useEffect(() => {
    try {
      if (data?.order.archivedAt) window.localStorage.removeItem(activeGuestOrderStorageKey);
      else window.localStorage.setItem(activeGuestOrderStorageKey, token);
    } catch { /* 微信无痕环境仍可使用当前进度链接 */ }
  }, [data?.order.archivedAt, token]);
  const currentUpdateKey = data?.order.statusUpdatedAt || "";
  const currentStatus = data?.order.status || "";
  const currentNotice = currentStatus ? statusNotices[currentStatus] : undefined;
  const showUpdateAlert = Boolean(currentNotice && currentUpdateKey && dismissedUpdate !== currentUpdateKey);
  const currentMenuUpdateKey = data?.order.publishedMenuUpdatedAt || "";
  const showMenuAlert = Boolean(!showUpdateAlert && data?.order.publishedMenu && currentMenuUpdateKey && dismissedMenuUpdate !== currentMenuUpdateKey);

  useEffect(() => {
    if ((!showUpdateAlert || !currentStatus) && !showMenuAlert) return;
    const previousTitle = document.title;
    const timer = window.setTimeout(() => {
      document.title = showMenuAlert ? "📜 今晚菜单已送达｜阿德小厨房" : currentStatus === "done" ? "🔔 开饭啦｜阿德小厨房" : "🔔 厨房有新进度｜阿德小厨房";
      if (typeof navigator.vibrate === "function") navigator.vibrate(currentStatus === "done" ? [250, 120, 250, 120, 400] : [160, 80, 160]);
    }, 0);
    return () => { window.clearTimeout(timer); document.title = previousTitle; };
  }, [showUpdateAlert, showMenuAlert, currentUpdateKey, currentMenuUpdateKey, currentStatus]);

  const enqueueReceipt = (receipt: PendingReadReceipt) => {
    setPendingRead(current => {
      const next = [...current.filter(item => item.action !== receipt.action), receipt];
      try { localStorage.setItem("ade-receipts:" + token, JSON.stringify(next)); } catch { /* retry in memory */ }
      return next;
    });
  };
  const acknowledgeUpdate = () => {
    if (!currentUpdateKey) return;
    enqueueReceipt({ action: "read-status", updateKey: currentUpdateKey });
    try { localStorage.setItem("ade-order-update:" + token, currentUpdateKey); } catch { /* ignore */ }
    setDismissedUpdate(currentUpdateKey);
  };
  const acknowledgeMenuUpdate = () => {
    if (!currentMenuUpdateKey) return;
    enqueueReceipt({ action: "read-menu", updateKey: currentMenuUpdateKey });
    try { localStorage.setItem("ade-order-menu-update:" + token, currentMenuUpdateKey); } catch { /* ignore */ }
    setDismissedMenuUpdate(currentMenuUpdateKey);
    window.setTimeout(() => document.getElementById("published-menu")?.scrollIntoView({ behavior: "smooth", block: "start" }), 60);
  };

  const savePublishedMenuImage = async () => {
    const node = publishedMenuRef.current;
    if (!node || !data?.order.publishedMenu || menuSaving) return;
    setMenuSaving(true);
    setMenuSaveNotice("");
    let restoreArtwork: (() => void) | null = null;
    try {
      await document.fonts?.ready;
      restoreArtwork = await prepareMenuArtworkForExport(node);
      const { toPng } = await import("html-to-image");
      const dataUrl = await toPng(node, { pixelRatio: 2, cacheBust: true });
      const isWeChatOrMobile = /MicroMessenger|iPhone|iPad|Android/i.test(navigator.userAgent || "");
      if (isWeChatOrMobile) {
        setExportedMenuImageUrl(dataUrl);
        setMenuSaveNotice("菜单图已生成：长按图片即可保存到相册或转发给微信好友");
      } else {
        const safeTitle = (data.order.publishedMenu.title || "今晚家宴").replace(/[^\w\u4e00-\u9fff-]+/g, "-").slice(0, 40) || "今晚家宴";
        const link = document.createElement("a");
        link.download = `${safeTitle}-${data.order.mealDate || "menu"}.png`;
        link.href = dataUrl;
        document.body.appendChild(link);
        link.click();
        link.remove();
        setMenuSaveNotice("菜单图片已开始保存，可以直接发给同桌朋友或朋友圈");
      }
    } catch {
      setMenuSaveNotice("当前浏览器暂不支持直接导出，可以长按或截屏保存");
    } finally {
      restoreArtwork?.();
      setMenuSaving(false);
    }
  };

  if (error && !data) return <main className="status-page"><section className="status-card"><span>阿德小厨房</span><h1>这张进度卡走丢了</h1><p>{error}</p><button onClick={() => void load()} disabled={refreshing}>{refreshing ? "正在重试…" : "重新加载进度"}</button><Link href="/">回到点菜页</Link></section></main>;
  if (!data) return <main className="status-page"><section className="status-card"><p>正在看看厨房里忙到哪一步了…</p></section></main>;
  const activeIndex = stages.findIndex((stage) => stage.id === data.order.status);
  return <main className={`status-page status-${data.invite?.theme || "warm"}`}>
    <style>{menuFontCss(menuFonts)}</style>
    {showUpdateAlert && currentNotice && <div className={`status-update-modal status-update-${data.order.status}`} role="alertdialog" aria-modal="true" aria-labelledby="status-update-title">
      <section>
        <div className="status-update-mark" aria-hidden="true">{currentNotice.mark}</div>
        <span>KITCHEN UPDATE · 强提醒</span>
        <h2 id="status-update-title">{currentNotice.title}</h2>
        <p>{data.order.progressNote || currentNotice.description}</p>
        <button type="button" onClick={acknowledgeUpdate}>{currentNotice.action}</button>
        <small>这条提醒确认后不会重复弹出</small>
      </section>
    </div>}
    {showMenuAlert && data.order.publishedMenu && <div className="status-update-modal status-update-menu" role="alertdialog" aria-modal="true" aria-labelledby="menu-update-title">
      <section>
        <div className="status-update-mark" aria-hidden="true">📜</div>
        <span>CHEF&apos;S MENU · 新菜单</span>
        <h2 id="menu-update-title">阿德把正式菜单排好啦</h2>
        <p>{data.order.publishedMenu.message || "今晚吃什么已经认真排好，随时可以回来翻菜单。"}</p>
        <button type="button" onClick={acknowledgeMenuUpdate}>打开今晚菜单</button>
        <small>菜单之后有调整，也会在这里自动更新</small>
      </section>
    </div>}
    <section className="status-card">
      <section className="status-thanks-hero" aria-label="主厨感谢">
        <Image src="/chef-serving-wide.jpg" width={2200} height={1236} alt="阿德主厨端上为朋友认真准备的菜" priority />
        <div><strong><i>谢谢你</i><i>来吃饭</i></strong></div>
        <p className="status-thanks-note">你点喜欢的，我认真做。</p>
      </section>
      <span>PRIVATE DINNER · 实时进度</span>
      <h1>{data.invite?.title || `${data.order.customerName}的这顿饭`}</h1>
      <p>{data.invite?.message || "慢慢等，好好吃，厨房正在认真准备。"}</p>
      <div className="status-live"><span><i />实时同步中</span><small>{updatedAt ? `最近检查 ${updatedAt.toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}` : "正在获取最新状态"} · 页面可见时每 30 秒检查 · 新进度弹窗提醒</small></div>
      {data.order.publishedMenu && data.order.dishesUpdatedAt > data.order.publishedMenuUpdatedAt && <div className="status-sync-warning">这桌刚调整过选菜，主厨正在重新核对正式菜单；下方菜单卡暂时以最新推送版本为准。</div>}
      {error && <div className="status-sync-warning">这次同步没有成功：{error}。已有进度仍然保留，可以稍后重试。</div>}
      {readSyncError && <div className="status-sync-warning">{readSyncError}</div>}
      <div className="status-meta"><strong>{data.order.mealDate}</strong><small>{data.order.guestCount} 位 · {data.order.dishSnapshot.length} 道菜</small></div>
      {data.order.status === "cancelled" ? <div className="status-cancelled">这场饭局暂时取消了，等我们下次再好好约。</div> : <ol className="status-timeline">{stages.map((stage, index) => <li className={index <= activeIndex ? "active" : ""} key={stage.id}><i>{index < activeIndex ? "✓" : index + 1}</i><div><strong>{stage.label}</strong><small>{stage.note}</small></div></li>)}</ol>}
      {data.order.progressNote && <blockquote>“{data.order.progressNote}”<small>— 主厨留言</small></blockquote>}
      {data.order.publishedMenu && <><section ref={publishedMenuRef} id="published-menu" className={`banquet-preview guest-published-menu template-${data.order.publishedMenu.template} menu-font-${menuFonts.some((font) => font.id === data.order.publishedMenu?.fontId) ? data.order.publishedMenu.fontId : "system-serif"}`}>
        <div className="menu-card-header">{data.order.publishedMenu.template === "archive-ledger" && <ArchiveCardArc id="archive-ledger-arc-guest" />}{data.order.publishedMenu.template !== "archive-ledger" && <small>阿德小厨房 · PRIVATE KITCHEN</small>}{data.order.publishedMenu.template !== "archive-ledger" && <><h2>{data.order.publishedMenu.title}</h2><p><strong>{data.order.publishedMenu.templateName || "阿德私房菜单"}</strong><span>{data.order.publishedMenu.subtitle || "CHEF'S PRIVATE MENU"}</span></p></>}<div className="archive-card-meta"><span>{data.order.publishedMenu.date || data.order.mealDate}{data.order.publishedMenu.time ? ` · ${data.order.publishedMenu.time}` : ""}</span>{data.order.publishedMenu.template !== "archive-ledger" && <span>{data.order.publishedMenu.occasion || "今晚相聚"}</span>}<span>{data.order.publishedMenu.guestCount || data.order.guestCount} 位宾客</span></div>{data.order.publishedMenu.template === "archive-ledger" && <div className="archive-card-ribbon">{data.order.publishedMenu.title}</div>}</div>
        {data.order.publishedMenu.template === "archive-ledger" && <ArchiveSideNotes />}
        <MenuCardCourses template={data.order.publishedMenu.template} courses={data.order.publishedMenu.courses} showDescriptions={data.order.publishedMenu.showDescriptions !== false} />
        <div className="menu-card-footer"><span>—</span><p>{data.order.publishedMenu.message}</p><small>{data.order.publishedMenu.chefCredit || "CHEF'S TABLE · 阿德私房呈献"}</small></div>
      </section>
      <div className="guest-menu-actions">
        <button type="button" className="guest-menu-save-button" onClick={() => void savePublishedMenuImage()} disabled={menuSaving}>{menuSaving ? "正在生成高清菜单图…" : "保存今晚菜单图（PNG）"}</button>
        {menuSaveNotice && <small className="guest-menu-save-notice" role="status">{menuSaveNotice}</small>}
      </div>
      <div className="guest-menu-updated">菜单会随主厨调整自动更新 · {data.order.publishedMenuUpdatedAt ? new Date(data.order.publishedMenuUpdatedAt).toLocaleString("zh-CN", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" }) : "刚刚送达"}</div>
      </>}
      {!data.order.publishedMenu && <div className="status-dishes"><small>今晚菜单</small><p>{data.order.dishSnapshot.map((dish) => dish.name).join(" · ")}</p><span>主厨排好正式菜单后，会在这里自动替换成完整菜单卡。</span></div>}
      {data.journal && <section className="guest-journal"><span>AFTER DINNER</span><h2>{data.journal.title}</h2><p>{data.journal.note}</p>{data.journal.imageUrls.length > 0 && <div>{data.journal.imageUrls.map((url, index) => <img src={url} alt={`饭局照片 ${index + 1}`} key={url} />)}</div>}</section>}
      {data.invite?.token && !data.order.archivedAt && data.order.status !== "cancelled" && data.order.status !== "done" && <Link className="status-add-dishes" href={`/invite/${data.invite.token}?add=1`}><strong>我还想加菜</strong><span>回到这桌点菜页面 →</span></Link>}
      <button onClick={() => void load()} disabled={refreshing}>{refreshing ? "正在同步厨房进度…" : "立即刷新厨房进度"}</button>
    </section>
    {exportedMenuImageUrl && (
      <div className="overlay checkout-overlay menu-save-overlay" onMouseDown={(event) => event.target === event.currentTarget && setExportedMenuImageUrl("")}>
        <section className="checkout-card menu-save-dialog" role="dialog" aria-modal="true" aria-label="长按保存菜单图">
          <button type="button" className="close" onClick={() => setExportedMenuImageUrl("")} aria-label="关闭菜单图预览">×</button>
          <span className="eyebrow">LONG PRESS TO SAVE</span>
          <h2>长按下方图片保存</h2>
          <p>微信内请直接长按菜单图片，选择“保存到手机”或“发送给朋友”。</p>
          <div className="menu-save-preview"><img src={exportedMenuImageUrl} alt="今晚正式菜单高清图" /></div>
        </section>
      </div>
    )}
  </main>;
}
