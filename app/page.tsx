"use client";

import { FormEvent, MouseEvent as ReactMouseEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { kitchenDate, parseDinnerPasscode } from "./kitchen-domain";
import { categories, type Dish } from "./menu";
import { activeGuestOrderStorageKey, isGuestOrderToken } from "./order-memory";
import { DishLightbox } from "./components/dish-lightbox";
import { OrderSuccessDialog } from "./components/order-success-dialog";
import { StoryHome } from "./components/story-home";
import { dishImageStyle } from "./image-crop";
import {
  categoryEmoji,
  cleanGuestDietaryTags,
  createClientRowId,
  dishThumbnailUrl,
  sharedGuestStorageKey,
} from "./kitchen-helpers";
import type {
  Cart,
  DinnerInvite,
  ManagedDish,
  MenuCategory,
  OrderItem,
  SharedDinner,
} from "./kitchen-types";

export default function Home({
  initialInviteToken = "",
  initialStage = "story",
}: {
  initialInviteToken?: string;
  initialStage?: "story" | "order";
}) {
  const dishGridRef = useRef<HTMLDivElement>(null);
  const sharedNameInputRef = useRef<HTMLInputElement>(null);
  const pendingSharedDishRef = useRef("");
  const dishesEtagRef = useRef("");
  const invitePollingRef = useRef(false);
  const inviteEtagRef = useRef("");
  const guestSubmitTapRef = useRef({ token: "", count: 0 });
  const cartRef = useRef<Cart>({});
  const selectionQueue = useRef(Promise.resolve());
  const selectionVersion = useRef(0);
  const selectionPending = useRef(new Map<string, number>());
  const orderRequestId = useRef("");
  const sharedGuestNameDirtyRef = useRef(false);

  const [guestSubmitUnlockedFor, setGuestSubmitUnlockedFor] = useState("");
  const guestSubmitUnlocked = Boolean(initialInviteToken && guestSubmitUnlockedFor === initialInviteToken);
  const [guestStage, setGuestStage] = useState<"story" | "order">(initialStage);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("stage") === "order" || params.get("add") === "1") {
      const id = window.requestAnimationFrame(() => setGuestStage("order"));
      return () => window.cancelAnimationFrame(id);
    }
  }, []);

  const [orderSearchOpen, setOrderSearchOpen] = useState(false);
  const [featuredExpanded, setFeaturedExpanded] = useState(false);
  const [collapsedMenuCategories, setCollapsedMenuCategories] = useState<Record<string, boolean>>({});
  const [activeCategory, setActiveCategory] = useState("全部");
  const [menuSearchQuery, setMenuSearchQuery] = useState("");
  const [menuDietaryFilter, setMenuDietaryFilter] = useState("");
  const [cart, setCart] = useState<Cart>({});
  const [cartOpen, setCartOpen] = useState(false);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [imageLightboxDish, setImageLightboxDish] = useState<Dish | null>(null);
  const [imageLightboxAspect, setImageLightboxAspect] = useState(1.48);
  const [customDishes, setCustomDishes] = useState<ManagedDish[]>([]);
  const [featuredOrder, setFeaturedOrder] = useState<string[]>([]);
  const [managedCategories, setManagedCategories] = useState<MenuCategory[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [chefSharedBusy, setChefSharedBusy] = useState(false);
  const [menuLoadState, setMenuLoadState] = useState<"loading" | "ready" | "error">("loading");
  const [activeInvite, setActiveInvite] = useState<DinnerInvite | null>(null);
  const [sharedDinner, setSharedDinner] = useState<SharedDinner | null>(null);
  const [sharedGuestName, setSharedGuestName] = useState("");
  const [sharedGuestSaving, setSharedGuestSaving] = useState(false);
  const [sharedSyncState, setSharedSyncState] = useState<"synced" | "syncing" | "error">("synced");
  const [inviteLoading, setInviteLoading] = useState(Boolean(initialInviteToken));
  const [orderProgressUrl, setOrderProgressUrl] = useState("");
  const [passcodeModalOpen, setPasscodeModalOpen] = useState(false);
  const [passcodeInput, setPasscodeInput] = useState("");
  const [passcodeSubmitting, setPasscodeSubmitting] = useState(false);
  const [leavingSharedDinner, setLeavingSharedDinner] = useState(false);
  const [orderSuccessOpen, setOrderSuccessOpen] = useState(false);
  const [guestOrderChecking, setGuestOrderChecking] = useState(true);
  const [notice, setNotice] = useState("");
  const [kitchenOpen, setKitchenOpen] = useState(true);
  const [checkoutDraft, setCheckoutDraft] = useState(() => ({
    customerName: "",
    mealDate: kitchenDate(),
    guestCount: "2",
    note: "",
  }));

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try { orderRequestId.current = sessionStorage.getItem("ade-pending-order:" + (initialInviteToken || "normal")) || ""; } catch { /* ignore */ }
      try {
        const scope = initialInviteToken || "normal";
        const saved = JSON.parse(localStorage.getItem("ade-cart:" + scope) || "{}");
        if (saved && typeof saved === "object" && !Array.isArray(saved)) {
          const next = Object.fromEntries(Object.entries(saved).filter((entry): entry is [string, number] => typeof entry[1] === "number" && Number.isInteger(entry[1]) && entry[1] > 0 && entry[1] <= 10));
          cartRef.current = next; setCart(next);
        }
        const fields = JSON.parse(localStorage.getItem("ade-checkout:" + scope) || "null");
        if (fields && typeof fields === "object" && !Array.isArray(fields)) {
          setCheckoutDraft({
            customerName: typeof fields.customerName === "string" ? fields.customerName.slice(0, 30) : "",
            mealDate: typeof fields.mealDate === "string" ? fields.mealDate : kitchenDate(),
            guestCount: String(fields.guestCount || "2"),
            note: typeof fields.note === "string" ? fields.note.slice(0, 200) : "",
          });
        }
      } catch { /* invalid local cart */ }
    }, 0);
    return () => window.clearTimeout(timer);
  }, [initialInviteToken]);

  const openDishLightbox = (dish: Dish, trigger: HTMLButtonElement) => {
    const bounds = trigger.getBoundingClientRect();
    setImageLightboxAspect(bounds.width > 0 && bounds.height > 0 ? bounds.width / bounds.height : 1.48);
    setImageLightboxDish(dish);
  };

  const closeDishLightbox = useCallback(() => setImageLightboxDish(null), []);

  const dishCatalog: Dish[] = customDishes;
  const allDishes = useMemo(() => dishCatalog.filter((dish) => dish.active !== false && dish.available !== false), [dishCatalog]);
  const availableDietaryTags = useMemo(
    () => Array.from(new Set(allDishes.flatMap((dish) => cleanGuestDietaryTags(dish.dietary)))).slice(0, 9),
    [allDishes],
  );
  const searchedDishes = useMemo(() => {
    const query = menuSearchQuery.trim().toLocaleLowerCase("zh-CN");
    return allDishes.filter((dish) => {
      const cleanTags = cleanGuestDietaryTags(dish.dietary);
      const matchesQuery = !query || [dish.name, dish.category, dish.slogan, dish.description, ...(dish.dietary || []), ...cleanTags]
        .some((value) => value?.toLocaleLowerCase("zh-CN").includes(query));
      const matchesDietary = !menuDietaryFilter || cleanTags.includes(menuDietaryFilter);
      return matchesQuery && matchesDietary;
    });
  }, [allDishes, menuDietaryFilter, menuSearchQuery]);
  const isMenuFiltering = Boolean(menuSearchQuery.trim() || menuDietaryFilter);
  const menuCategories = useMemo(() => managedCategories.length
    ? managedCategories.map((category) => category.name).filter((name) => allDishes.some((dish) => dish.category === name))
    : Array.from(new Set([...categories, ...allDishes.map((dish) => dish.category)])), [managedCategories, allDishes]);
  const filteredDishes = activeCategory === "全部"
    ? searchedDishes
    : searchedDishes.filter((dish) => dish.category === activeCategory);
  const featuredRank = useMemo(() => new Map(featuredOrder.map((id, idx) => [id, idx])), [featuredOrder]);
  const recommendedDishes = useMemo(() => {
    const featured = allDishes
      .filter((dish) => dish.featured)
      .sort((a, b) => (featuredRank.get(a.id) ?? Number.MAX_SAFE_INTEGER) - (featuredRank.get(b.id) ?? Number.MAX_SAFE_INTEGER));
    if (!menuDietaryFilter) return featured;
    return featured.filter((dish) => cleanGuestDietaryTags(dish.dietary).includes(menuDietaryFilter));
  }, [allDishes, featuredRank, menuDietaryFilter]);
  const managedCategoryEmoji = useMemo(() => Object.fromEntries(managedCategories.map((category) => [category.name, category.emoji || categoryEmoji[category.name] || "•"])), [managedCategories]);
  const categorizedMenuGroups = useMemo(() => {
    if (activeCategory !== "全部") {
      return filteredDishes.length ? [{ name: activeCategory, dishes: filteredDishes }] : [];
    }
    const groups: Array<{ name: string; dishes: Dish[] }> = [];
    menuCategories.forEach((category) => {
      const categoryDishes = searchedDishes.filter((dish) => dish.category === category);
      if (categoryDishes.length) groups.push({ name: category, dishes: categoryDishes });
    });
    const known = new Set(menuCategories);
    const uncategorized = searchedDishes.filter((dish) => !known.has(dish.category));
    if (uncategorized.length) groups.push({ name: "其他", dishes: uncategorized });
    return groups;
  }, [activeCategory, filteredDishes, searchedDishes, menuCategories]);

  const cartCount = Object.values(cart).reduce((sum, quantity) => sum + quantity, 0);
  const menuReadOnly = !kitchenOpen;
  const isSharedInvite = activeInvite?.mode === "shared";
  const isSharedChef = Boolean(isSharedInvite && sharedDinner?.isChef);
  const currentSharedGuest = sharedDinner?.guests.find((guest) => guest.id === sharedDinner.guestId);
  const sharedNameRequired = isSharedInvite && !isSharedChef && (!currentSharedGuest?.displayName.trim() || currentSharedGuest.displayName.trim() === "朋友");
  const menuSelectionDisabled = (!isSharedChef && menuReadOnly) || Boolean(initialInviteToken && (!activeInvite || inviteLoading));
  const brandedInvite = activeInvite && !isSharedInvite ? activeInvite : null;
  const cartItems = allDishes
    .filter((dish) => cart[dish.id])
    .map((dish) => ({ ...dish, quantity: cart[dish.id] }));
  const sharedAggregateItems = sharedDinner?.aggregate.map((item) => ({ ...item, dish: allDishes.find((dish) => dish.id === item.dishId) })).filter((item): item is OrderItem & { dish: Dish } => Boolean(item.dish)) || [];
  const sharedAggregatePortionCount = (sharedDinner?.aggregate || []).reduce((sum, item) => sum + item.quantity, 0);
  const sharedDishSelections = useMemo(() => {
    const selections = new Map<string, Array<{ guestId: string; displayName: string; quantity: number }>>();
    sharedDinner?.selections.forEach((guest) => {
      guest.items.forEach((item) => {
        const list = selections.get(item.dishId) || [];
        list.push({ guestId: guest.guestId, displayName: guest.displayName || "朋友", quantity: item.quantity });
        selections.set(item.dishId, list);
      });
    });
    return selections;
  }, [sharedDinner]);
  const sharedDishTotals = useMemo(() => new Map((sharedDinner?.aggregate || []).map((item) => [item.dishId, item.quantity])), [sharedDinner]);
  const renderSharedDishSelections = (dishId: string) => {
    if (activeInvite?.mode !== "shared") return null;
    const selections = sharedDishSelections.get(dishId) || [];
    if (!selections.length) return null;
    const total = sharedDishTotals.get(dishId) || selections.reduce((sum, selection) => sum + selection.quantity, 0);
    return <div className="dish-selection-badge" aria-label={`这道菜已被朋友选中，共 ${total} 份`}><span>这桌已选 {total} 份</span>{selections.map((selection) => <b key={selection.guestId}>{selection.displayName}</b>)}</div>;
  };

  const syncSelection = (dishId: string, quantity: number, token: string, guestToken: string) => {
    setSharedSyncState("syncing");
    selectionVersion.current++;
    selectionPending.current.set(dishId, quantity);
    selectionQueue.current = selectionQueue.current.catch(() => {}).then(async () => {
      const response = await fetch("/api/invites/" + token, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "set-selection", guestToken, dishId, quantity }) });
      if (!response.ok) { const data = await response.json(); throw new Error(data.error || "选菜同步失败"); }
      if (selectionPending.current.get(dishId) === quantity) selectionPending.current.delete(dishId);
      if (!selectionPending.current.size) setSharedSyncState("synced");
    });
    void selectionQueue.current.catch(error => { setSharedSyncState("error"); setNotice(error instanceof Error ? error.message : "选菜尚未同步，提交时会重试"); });
  };

  const chefAdjustSharedDish = async (inviteToken: string, dishId: string, nextQuantity: number) => {
    if (chefSharedBusy || submitting) return;
    setChefSharedBusy(true);
    setSharedSyncState("syncing");
    try {
      const response = await fetch(`/api/invites/${inviteToken}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "chef-set-dish-total", dishId, quantity: Math.max(0, Math.min(20, nextQuantity)) }),
      });
      const data = await response.json().catch(() => ({})) as { shared?: SharedDinner; error?: string };
      if (!response.ok || !data.shared) throw new Error(data.error || "调整菜品失败，请重试");
      if (activeInvite?.token === inviteToken) setSharedDinner(data.shared);
      setSharedSyncState("synced");
    } catch (error) {
      setSharedSyncState("error");
      setNotice(error instanceof Error ? error.message : "调整菜品失败，请重试");
    } finally {
      setChefSharedBusy(false);
    }
  };

  const chefRemoveSharedGuestDish = async (inviteToken: string, guestId: string, dishId: string) => {
    if (chefSharedBusy || submitting) return;
    setChefSharedBusy(true);
    setSharedSyncState("syncing");
    try {
      const response = await fetch(`/api/invites/${inviteToken}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "chef-set-guest-selection", guestId, dishId, quantity: 0 }),
      });
      const data = await response.json().catch(() => ({})) as { shared?: SharedDinner; error?: string };
      if (!response.ok || !data.shared) throw new Error(data.error || "移除菜品失败，请重试");
      if (activeInvite?.token === inviteToken) setSharedDinner(data.shared);
      setSharedSyncState("synced");
    } catch (error) {
      setSharedSyncState("error");
      setNotice(error instanceof Error ? error.message : "移除菜品失败，请重试");
    } finally {
      setChefSharedBusy(false);
    }
  };

  const updateQuantity = (dishId: string, change: number) => {
    if (isSharedChef && activeInvite) {
      if (submitting) { setNotice("正在提交中，请稍候"); return; }
      const nextTotal = Math.min(20, Math.max(0, (sharedDishTotals.get(dishId) || 0) + change));
      void chefAdjustSharedDish(activeInvite.token, dishId, nextTotal);
      return;
    }
    if (!kitchenOpen || submitting) { setNotice("当前暂不能修改选菜"); return; }
    if (initialInviteToken && (!activeInvite || inviteLoading)) { setNotice("邀请菜单正在加载，请稍候再点菜"); return; }
    if (sharedNameRequired || (activeInvite?.mode === "shared" && !sharedDinner?.guestToken)) {
      if (change > 0) pendingSharedDishRef.current = dishId;
      setNotice("先写下你的称呼并点“确认称呼”，确认后会自动为你加上这道菜");
      sharedNameInputRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      window.setTimeout(() => sharedNameInputRef.current?.focus(), 260);
      return;
    }
    const next = Math.min(10, Math.max(0, (cartRef.current[dishId] || 0) + change));
    const updated = { ...cartRef.current, [dishId]: next };
    if (!next) delete updated[dishId];
    cartRef.current = updated;
    setCart(updated);
    if (activeInvite?.mode !== "shared") { try { localStorage.setItem("ade-cart:" + (initialInviteToken || "normal"), JSON.stringify(updated)); } catch { /* in-memory cart */ } }
    if (activeInvite?.mode === "shared" && sharedDinner?.guestToken) syncSelection(dishId, next, activeInvite.token, sharedDinner.guestToken);
  };

  const selectMenuCategory = (category: string) => {
    setActiveCategory(category);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const toggleMenuCategoryCollapse = (category: string) => {
    setCollapsedMenuCategories((current) => ({ ...current, [category]: !current[category] }));
  };

  const loadDishes = async () => {
    try {
      const response = await fetch("/api/dishes", {
        cache: "no-store",
        headers: dishesEtagRef.current ? { "if-none-match": dishesEtagRef.current } : {},
      });
      if (response.status === 304) return;
      const data = await response.json() as { dishes?: ManagedDish[]; featuredOrder?: string[]; error?: string };
      if (!response.ok) throw new Error(data.error || "菜单加载失败");
      dishesEtagRef.current = response.headers.get("etag") || "";
      setCustomDishes(data.dishes || []);
      if (Array.isArray(data.featuredOrder)) setFeaturedOrder(data.featuredOrder);
      setMenuLoadState("ready");
    } catch (error) {
      setMenuLoadState("error");
      setNotice(error instanceof Error ? error.message : "菜单加载失败");
    }
  };

  const loadCategories = async () => {
    try {
      const response = await fetch("/api/categories", { cache: "no-store" });
      const data = await response.json() as { categories?: MenuCategory[] };
      if (response.ok) setManagedCategories(data.categories || []);
    } catch { /* 分类仍可从菜品中自动生成 */ }
  };

  const loadKitchenStatus = async () => {
    try {
      const response = await fetch("/api/kitchen-status", { cache: "no-store" });
      const data = await response.json() as { open?: boolean };
      if (response.ok && typeof data.open === "boolean") {
        setKitchenOpen(data.open);
        if (!data.open) {
          setCart({}); cartRef.current = {};
          setCartOpen(false);
          setCheckoutOpen(false);
        }
      }
    } catch { /* 默认保持营业，不阻塞菜单浏览 */ }
  };

  const loadInvite = async (token: string, silent = false) => {
    const version = selectionVersion.current;
    if (!silent) setInviteLoading(true);
    try {
      let guestToken = "";
      try { guestToken = window.localStorage.getItem(sharedGuestStorageKey(token)) || ""; } catch { /* 无痕模式仍可临时加入 */ }
      const response = await fetch(`/api/invites/${token}${guestToken ? `?guestToken=${encodeURIComponent(guestToken)}` : ""}`, { cache: "no-store", headers: inviteEtagRef.current ? { "if-none-match": inviteEtagRef.current } : {} });
      if (response.status === 304) return;
      const data = await response.json() as { invite?: DinnerInvite; dishes?: ManagedDish[]; categories?: MenuCategory[]; featuredOrder?: string[]; shared?: SharedDinner; error?: string };
      if (!response.ok || !data.invite) throw new Error(data.error || "邀请加载失败");
      setActiveInvite(data.invite);
      inviteEtagRef.current = response.headers.get("etag") || "";
      setManagedCategories(data.categories || []);
      setCustomDishes(data.dishes || []);
      if (Array.isArray(data.featuredOrder)) setFeaturedOrder(data.featuredOrder);
      setMenuLoadState("ready");
      if (data.shared) {
        setSharedDinner(data.shared);
        const currentGuest = data.shared.guests.find((guest) => guest.id === data.shared?.guestId);
        if (currentGuest && !sharedGuestNameDirtyRef.current) setSharedGuestName(currentGuest.displayName);
        if (!currentGuest) { cartRef.current = {}; setCart({}); }
        const own = data.shared.selections.find((item) => item.guestId === data.shared?.guestId);
        if (own && !selectionPending.current.size && version === selectionVersion.current) { const next = Object.fromEntries(own.items.map(item => [item.dishId, item.quantity])); cartRef.current = next; setCart(next); }
      } else {
        setSharedDinner(null);
      }
      if (!silent) setActiveCategory("全部");
    } catch (error) {
      setMenuLoadState("error");
      if (!silent) setNotice(error instanceof Error ? error.message : "邀请加载失败");
    } finally {
      if (!silent) setInviteLoading(false);
    }
  };

  const saveSharedGuestName = async () => {
    if (!activeInvite || activeInvite.mode !== "shared") return;
    const displayName = sharedGuestName.trim().slice(0, 30);
    if (!displayName || displayName === "朋友") { setNotice("请输入能让大家认出你的称呼"); return; }
    setSharedGuestSaving(true);
    try {
      const response = await fetch(`/api/invites/${activeInvite.token}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "join", guestToken: sharedDinner?.guestId ? sharedDinner.guestToken : "", displayName }) });
      const data = await response.json() as { guestToken?: string; error?: string };
      if (!response.ok || !data.guestToken) throw new Error(data.error || "称呼保存失败，请稍后再试");
      try { window.localStorage.setItem(sharedGuestStorageKey(activeInvite.token), data.guestToken); } catch { /* 无痕模式仅保留当前页面 */ }
      sharedGuestNameDirtyRef.current = false;
      setSharedGuestName(displayName);
      const pendingDishId = pendingSharedDishRef.current;
      pendingSharedDishRef.current = "";
      let carriedCount = 0;
      const carryKey = `ade-passcode-carry:${activeInvite.token}`;
      let carried: Record<string, number> = {};
      try {
        const rawCarry = window.sessionStorage.getItem(carryKey);
        if (rawCarry) {
          carried = JSON.parse(rawCarry) as Record<string, number>;
          window.sessionStorage.removeItem(carryKey);
        }
      } catch { /* ignore carry storage errors */ }
      const merged = { ...cartRef.current };
      Object.entries(carried).forEach(([dishId, qty]) => {
        if (typeof qty === "number" && qty > 0 && allDishes.some((dish) => dish.id === dishId && !dish.soldOut)) {
          const nextQty = Math.min(10, Math.max(merged[dishId] || 0, qty));
          merged[dishId] = nextQty;
          carriedCount += 1;
          syncSelection(dishId, nextQty, activeInvite.token, data.guestToken!);
        }
      });
      if (pendingDishId) {
        const nextQty = Math.min(10, (merged[pendingDishId] || 0) + 1);
        merged[pendingDishId] = nextQty;
        syncSelection(pendingDishId, nextQty, activeInvite.token, data.guestToken);
      }
      if (carriedCount > 0 || pendingDishId) {
        cartRef.current = merged;
        setCart(merged);
      }
      await loadInvite(activeInvite.token, true);
      setNotice(
        carriedCount > 0
          ? `已确认称呼：${displayName}，并带入你刚才选的 ${carriedCount} 道菜`
          : pendingDishId
            ? `已确认称呼：${displayName}，并为你加上刚才那道菜`
            : `已确认称呼：${displayName}，大家会看到你点的菜`,
      );
    } catch (error) { setNotice(error instanceof Error ? error.message : "称呼保存失败，请稍后再试"); }
    finally { setSharedGuestSaving(false); }
  };

  const submitDinnerPasscode = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (passcodeSubmitting) return;
    const parsed = parseDinnerPasscode(passcodeInput);
    if (!parsed) {
      setNotice("请输入有效的 4 位日期暗号（例如 1205）");
      return;
    }
    setPasscodeSubmitting(true);
    try {
      const response = await fetch("/api/invites/passcode", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ passcode: parsed.passcode }),
      });
      const data = await response.json().catch(() => ({})) as { invite?: DinnerInvite; created?: boolean; error?: string };
      if (!response.ok || !data.invite?.token) throw new Error(data.error || "进入暗号饭局失败，请稍后重试");
      const currentCartEntries = Object.entries(cartRef.current).filter(([, qty]) => qty > 0);
      if (currentCartEntries.length > 0) {
        try {
          window.sessionStorage.setItem(`ade-passcode-carry:${data.invite.token}`, JSON.stringify(Object.fromEntries(currentCartEntries)));
        } catch { /* ignore storage errors */ }
      }
      setPasscodeModalOpen(false);
      setCartOpen(false);
      setPasscodeInput("");
      window.location.assign(`/invite/${data.invite.token}?stage=order`);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "进入暗号饭局失败，请稍后重试");
    } finally {
      setPasscodeSubmitting(false);
    }
  };

  const leaveSharedDinner = async () => {
    if (!activeInvite || activeInvite.mode !== "shared" || leavingSharedDinner) return;
    if (sharedDinner?.orderToken) {
      setNotice("这桌菜单已经提交进厨房，不能再退出了");
      return;
    }
    setLeavingSharedDinner(true);
    try {
      const response = await fetch(`/api/invites/${activeInvite.token}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "leave", guestToken: sharedDinner?.guestToken || "" }),
      });
      const data = await response.json().catch(() => ({})) as { ok?: boolean; error?: string };
      if (!response.ok) throw new Error(data.error || "退出失败，请重试");
      try {
        window.localStorage.removeItem(sharedGuestStorageKey(activeInvite.token));
        window.sessionStorage.removeItem(`ade-passcode-carry:${activeInvite.token}`);
      } catch { /* ignore storage errors */ }
      window.location.assign("/?stage=order");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "退出失败，请稍后重试");
      setLeavingSharedDinner(false);
    }
  };

  useEffect(() => {
    let active = true;
    let redirecting = false;
    const bootstrap = window.setTimeout(async () => {
      let token = "";
      try {
        const currentUrl = new URL(window.location.href);
        if (currentUrl.searchParams.get("add") === "1") {
          if (active) setGuestOrderChecking(false);
          return;
        }
        if (currentUrl.searchParams.get("order") === "archived") {
          window.localStorage.removeItem(activeGuestOrderStorageKey);
          currentUrl.searchParams.delete("order");
          window.history.replaceState(null, "", `${currentUrl.pathname}${currentUrl.search}${currentUrl.hash}`);
          if (active) setGuestOrderChecking(false);
          return;
        }
        token = window.localStorage.getItem(activeGuestOrderStorageKey) || "";
        if (!isGuestOrderToken(token)) {
          window.localStorage.removeItem(activeGuestOrderStorageKey);
          if (active) setGuestOrderChecking(false);
          return;
        }
        const response = await fetch(`/api/order-status/${token}`, { cache: "no-store" });
        if (response.ok) {
          const payload = await response.json() as { order?: { archivedAt?: string } };
          if (payload.order?.archivedAt) {
            window.localStorage.removeItem(activeGuestOrderStorageKey);
            if (active) setGuestOrderChecking(false);
            return;
          }
        } else if (response.status === 404) {
          window.localStorage.removeItem(activeGuestOrderStorageKey);
          if (active) setGuestOrderChecking(false);
          return;
        }
        redirecting = true;
        window.location.replace(`/order/${token}`);
      } catch {
        if (isGuestOrderToken(token)) {
          redirecting = true;
          window.location.replace(`/order/${token}`);
        } else if (active) {
          setGuestOrderChecking(false);
        }
      } finally {
        if (active && !redirecting) setGuestOrderChecking(false);
      }
    }, 0);
    return () => {
      active = false;
      window.clearTimeout(bootstrap);
    };
  }, []);

  useEffect(() => {
    let timer = 0;
    let poll: (() => void) | null = null;
    const bootstrap = window.setTimeout(() => {
      loadKitchenStatus();
      if (initialInviteToken) loadInvite(initialInviteToken);
      else { loadDishes(); loadCategories(); }
      poll = () => {
        if (document.visibilityState !== "visible") return;
        loadKitchenStatus();
        if (initialInviteToken) {
          if (invitePollingRef.current) return;
          invitePollingRef.current = true;
          void loadInvite(initialInviteToken, true).finally(() => { invitePollingRef.current = false; });
        } else { loadDishes(); loadCategories(); }
      };
      timer = window.setInterval(poll, initialInviteToken ? 5000 : 30000);
      document.addEventListener("visibilitychange", poll);
    }, 0);
    return () => {
      window.clearTimeout(bootstrap);
      if (timer) window.clearInterval(timer);
      if (poll) document.removeEventListener("visibilitychange", poll);
    };
  }, [initialInviteToken]);

  useEffect(() => {
    const addModeFromUrl = typeof window !== "undefined" && new URL(window.location.href).searchParams.get("add") === "1";
    if (!initialInviteToken || addModeFromUrl || orderProgressUrl) return;
    const orderToken = sharedDinner?.orderToken;
    if (!orderToken) return;
    window.location.replace(`/order/${orderToken}`);
  }, [initialInviteToken, orderProgressUrl, sharedDinner?.orderToken]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(""), 3200);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const updateCheckoutField = (field: keyof typeof checkoutDraft, value: string) => {
    const next = { ...checkoutDraft, [field]: value };
    setCheckoutDraft(next);
    try { localStorage.setItem("ade-checkout:" + (initialInviteToken || "normal"), JSON.stringify(next)); } catch { /* form still works without persistence */ }
  };

  const openCheckout = () => {
    if (activeInvite?.mode === "shared") {
      if (!isSharedChef && !guestSubmitUnlocked) return;
      if (!isSharedChef && (sharedNameRequired || !sharedDinner?.guestToken)) return setNotice("请先填写并确认你的称呼，再提交这桌菜单");
      if (!sharedDinner?.aggregate.length) return setNotice("大家还没有选菜，先挑几道喜欢的吧");
      if (!kitchenOpen) return setNotice("阿德今天休息，等绿灯亮起再来提交");
    }
    const defaultGuestCount = activeInvite?.mode === "shared"
      ? String(Math.max(1, (sharedDinner?.guests.filter((g) => g.displayName !== "主厨阿德").length || sharedDinner?.guests.length || 1)))
      : checkoutDraft.guestCount;
    const next = { ...checkoutDraft, customerName: isSharedChef ? "主厨阿德" : checkoutDraft.customerName, guestCount: defaultGuestCount, mealDate: activeInvite?.mealDate || checkoutDraft.mealDate || kitchenDate() };
    setCheckoutDraft(next);
    try { localStorage.setItem("ade-checkout:" + (initialInviteToken || "normal"), JSON.stringify(next)); } catch { /* ignore */ }
    setCheckoutOpen(true);
  };

  const submitOrder = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;
    if (activeInvite?.mode === "shared") {
      if (!isSharedChef && !guestSubmitUnlocked) return setNotice("请先点五次顶部的阿德小厨房 logo，开启提交模式");
      if (!isSharedChef && (!sharedDinner?.guestToken || sharedNameRequired)) return setNotice("请先填写并确认你的称呼，再提交这桌菜单");
      if (!kitchenOpen) return setNotice("阿德今天休息，等绿灯亮起再来提交");
      setSubmitting(true);
      const form = new FormData(event.currentTarget);
      try {
        if (!isSharedChef && sharedDinner?.guestToken) {
          await selectionQueue.current.catch(() => {});
          for (const [dishId, quantity] of selectionPending.current) {
            const syncResponse = await fetch(`/api/invites/${activeInvite.token}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "set-selection", guestToken: sharedDinner.guestToken, dishId, quantity }) });
            const syncData = await syncResponse.json().catch(() => ({})) as { error?: string };
            if (!syncResponse.ok) throw new Error(syncData.error || "有菜品还没同步成功，请重试");
            if (selectionPending.current.get(dishId) === quantity) selectionPending.current.delete(dishId);
          }
        }
        const submitBody = isSharedChef
          ? { action: "submit", displayName: "主厨阿德", guestCount: Number(form.get("guestCount")), note: form.get("note") }
          : { action: "submit", guestToken: sharedDinner?.guestToken, guestCount: Number(form.get("guestCount")), note: form.get("note") };
        const response = await fetch(`/api/invites/${activeInvite.token}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(submitBody) });
        const data = await response.json() as { error?: string; orderToken?: string; guestToken?: string };
        if (!response.ok || !data.orderToken) throw new Error(data.error || "共享菜单提交失败，请重试");
        try { window.localStorage.setItem(activeGuestOrderStorageKey, data.orderToken); } catch { /* 当前进度链接仍可正常打开 */ }
        setOrderProgressUrl(`/order/${data.orderToken}`);
        setOrderSuccessOpen(true);
        setCheckoutOpen(false);
        setCartOpen(false);
        setGuestSubmitUnlockedFor("");
        setNotice("这桌菜单已送进厨房，大家都可以查看实时进度 🍽️");
      } catch (error) {
        setNotice(error instanceof Error ? error.message : "共享菜单提交失败，请稍后重试");
      } finally {
        setSubmitting(false);
      }
      return;
    }
    if (!kitchenOpen) return setNotice("阿德今天休息，菜单可以慢慢看，等绿灯亮起再来点菜吧");
    const formElement = event.currentTarget;
    setSubmitting(true);
    const form = new FormData(formElement);
    try {
      if (!orderRequestId.current) orderRequestId.current = createClientRowId();
      try { sessionStorage.setItem("ade-pending-order:" + (initialInviteToken || "normal"), orderRequestId.current); } catch { /* in-memory retry */ }
      const response = await fetch("/api/orders", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          requestId: orderRequestId.current,
          customerName: form.get("customerName"),
          mealDate: form.get("mealDate"),
          guestCount: Number(form.get("guestCount")),
          note: form.get("note"),
          dishes: Object.entries(cartRef.current).map(([dishId, quantity]) => ({ dishId, quantity })),
          inviteToken: initialInviteToken || undefined,
        }),
      });
      const data = await response.json() as { error?: string; orderToken?: string; guestToken?: string };
      if (!response.ok) throw new Error(data.error || "提交失败，请再试一次");
      setCart({}); cartRef.current = {};
      orderRequestId.current = "";
      try { sessionStorage.removeItem("ade-pending-order:" + (initialInviteToken || "normal")); localStorage.removeItem("ade-cart:" + (initialInviteToken || "normal")); localStorage.removeItem("ade-checkout:" + (initialInviteToken || "normal")); } catch { /* ignore */ }
      setCheckoutOpen(false);
      setCartOpen(false);
      const progressToken = data.orderToken || data.guestToken;
      if (progressToken) {
        try { window.localStorage.setItem(activeGuestOrderStorageKey, progressToken); } catch { /* 当前进度链接仍可正常打开 */ }
        setOrderProgressUrl(`/order/${progressToken}`);
        setOrderSuccessOpen(true);
      }
      setNotice("点菜成功！厨房进度卡已经准备好 🍽️");
      formElement.reset();
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "提交失败，请再试一次");
    } finally {
      setSubmitting(false);
    }
  };

  const handleInviteLogoTap = (event?: ReactMouseEvent<HTMLElement>) => {
    if (activeInvite?.mode !== "shared" || !sharedDinner || sharedDinner.orderToken) return;
    event?.preventDefault();
    if (guestSubmitUnlocked) return;
    const count = guestSubmitTapRef.current.token === activeInvite.token ? guestSubmitTapRef.current.count + 1 : 1;
    guestSubmitTapRef.current = { token: activeInvite.token, count };
    if (count < 5) return;
    guestSubmitTapRef.current = { token: activeInvite.token, count: 0 };
    setGuestSubmitUnlockedFor(activeInvite.token);
    setNotice("提交模式已开启；确认称呼后可把大家选的菜单送进厨房");
  };

  if (guestOrderChecking) {
    return <main className="status-page guest-order-resume"><section className="status-card"><span>阿德小厨房</span><h1>正在找回这顿饭</h1><p>上次点过的菜还在，我带你回到厨房进度页。</p></section></main>;
  }

  const today = kitchenDate();
  const storyInviteBanner = isSharedInvite
    ? `阿德邀请你一起点今晚的菜${activeInvite?.title ? ` · ${activeInvite.title}` : " · 共享饭局"}`
    : brandedInvite
      ? `${brandedInvite.title}${brandedInvite.mealDate ? ` · ${brandedInvite.mealDate}` : ""}`
      : "";
  const showingStoryHome = guestStage === "story" && !orderProgressUrl;

  return (
    <main className={showingStoryHome ? "friend-menu is-story-stage" : "friend-menu is-order-stage"}>
      {showingStoryHome ? (
        <StoryHome
          kitchenOpen={kitchenOpen}
          inviteBanner={storyInviteBanner}
          onStartOrdering={() => {
            setGuestStage("order");
            window.scrollTo({ top: 0, behavior: "instant" });
          }}
          onLogoTap={() => handleInviteLogoTap()}
        />
      ) : (
        <div className="v2-order-page">
          <header className="v2-order-header">
            <div className="v2-order-header-inner">
              <div className="v2-order-header-top">
                <button
                  type="button"
                  className="v2-back-story-btn"
                  onClick={() => {
                    setGuestStage("story");
                    window.scrollTo({ top: 0, behavior: "instant" });
                  }}
                >
                  ← 厨房故事
                </button>
                <button type="button" className="v2-order-title-btn" onClick={handleInviteLogoTap}>
                  {brandedInvite ? brandedInvite.title : "今晚菜单"}
                </button>
                <div className="v2-header-right-tools">
                  {!isSharedInvite ? (
                    <button
                      type="button"
                      className="v2-passcode-trigger"
                      onClick={() => setPasscodeModalOpen(true)}
                      aria-label="输入 4 位日期暗号加入共享饭局"
                    >
                      饭局暗号
                    </button>
                  ) : (!sharedDinner?.orderToken && !isSharedChef) ? (
                    <button
                      type="button"
                      className="v2-leave-shared-btn"
                      disabled={leavingSharedDinner}
                      onClick={() => void leaveSharedDinner()}
                    >
                      {leavingSharedDinner ? "退出中…" : "退出暗号点餐"}
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className={`v2-search-toggle${orderSearchOpen || menuSearchQuery ? " active" : ""}`}
                    onClick={() => {
                      if (orderSearchOpen) {
                        setOrderSearchOpen(false);
                        setMenuSearchQuery("");
                      } else {
                        setOrderSearchOpen(true);
                      }
                    }}
                    aria-label="搜索菜品"
                  >
                    ⌕ 搜菜
                  </button>
                  <span className={`v2-status-dot${kitchenOpen ? "" : " closed"}`}>
                    ● {kitchenOpen ? "接单中" : "今日休息"}
                  </span>
                  <Link className="v2-chef-link" href="/chef">主厨工作台</Link>
                </div>
              </div>

              {(orderSearchOpen || menuSearchQuery) && (
                <div className="v2-search-bar" role="search" aria-label="搜索菜品">
                  <input
                    type="search"
                    value={menuSearchQuery}
                    onChange={(event) => setMenuSearchQuery(event.target.value)}
                    placeholder="输入菜名、口味或忌口标签，例如：排骨、虾、牛腩…"
                    aria-label="搜索菜品"
                    autoFocus
                  />
                  {menuSearchQuery && <button type="button" onClick={() => setMenuSearchQuery("")} aria-label="清空搜索">×</button>}
                </div>
              )}

              <div className="v2-h-scroll-wrap">
                <div className="v2-h-scroll-strip" role="tablist" aria-label="菜品大类">
                  {["全部", ...menuCategories].map((category) => {
                    const count = category === "全部" ? searchedDishes.length : searchedDishes.filter((dish) => dish.category === category).length;
                    return (
                      <button
                        type="button"
                        role="tab"
                        aria-selected={activeCategory === category}
                        key={category}
                        className={`v2-cat-pill${activeCategory === category ? " active" : ""}`}
                        onClick={() => selectMenuCategory(category)}
                      >
                        {category !== "全部" && <span aria-hidden="true">{managedCategoryEmoji[category] || categoryEmoji[category] || ""}</span>}
                        <b>{category}</b>
                        <small>{count}</small>
                      </button>
                    );
                  })}
                </div>
              </div>

              {availableDietaryTags.length > 0 && (
                <div className="v2-h-scroll-wrap">
                  <div className="v2-h-scroll-strip" role="group" aria-label="忌口与特点快筛">
                    <button
                      type="button"
                      className={`v2-tag-pill${!menuDietaryFilter ? " active" : ""}`}
                      onClick={() => setMenuDietaryFilter("")}
                    >
                      全部口味
                    </button>
                    {availableDietaryTags.map((tag) => (
                      <button
                        type="button"
                        key={tag}
                        className={`v2-tag-pill${menuDietaryFilter === tag ? " active" : ""}`}
                        onClick={() => setMenuDietaryFilter((current) => current === tag ? "" : tag)}
                      >
                        {tag}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </header>

          <div className="v2-order-body" id="weekly-menu" ref={dishGridRef}>
            {orderProgressUrl && <section className="order-success-card"><span>谢谢你来吃饭</span><h2>这份想吃的，阿德已经接住了</h2><p>从确认、买菜到开火，这张进度卡都会及时告诉你。带着好胃口来，剩下的交给厨房。</p><a href={orderProgressUrl}>查看我的厨房进度 <b>→</b></a></section>}

            {menuReadOnly && <div className="menu-readonly-notice" role="status"><span>歇</span><div><strong>今天先看菜单，不接新点单</strong><p>厨房今天休息，喜欢的菜可以先记在心里，等重新亮起绿灯再约起来。</p></div></div>}
            {inviteLoading && <div className="invite-loading">正在把共享菜单端上来…</div>}

            {activeInvite?.mode === "shared" && sharedDinner && <section className="shared-dinner-bar" aria-label="多人共享饭局">
              <div className="shared-dinner-intro">
                <span>SHARED DINNER · {sharedDinner.guests.length} 位参与{activeInvite.passcode ? ` · 暗号 ${activeInvite.passcode}` : ""}</span>
                <strong>{isSharedChef ? "主厨管理模式 · 可直接删改加菜并提交" : "大家点了什么，一眼就能看见"}</strong>
                <em className={`shared-sync-state ${sharedSyncState}`}>{sharedSyncState === "syncing" ? "正在同步选菜…" : sharedSyncState === "error" ? "同步中断，请重试刚才的操作" : "✓ 已与这桌同步"}</em>
              </div>
              {isSharedChef ? (
                <div className="shared-chef-banner" role="status">
                  <strong>主厨管理模式</strong>
                </div>
              ) : (
                <div className={`shared-name-field${sharedNameRequired ? " needs-name" : ""}`}>
                  {sharedNameRequired && <p className="shared-name-alert" role="alert">先写下你的称呼并点“确认称呼”，才能开始点菜。每位朋友请用自己的称呼。</p>}
                  <label htmlFor="shared-guest-name"><small>你的称呼 {sharedNameRequired ? "· 必填" : "· 可修改"}</small></label>
                  <div className="shared-name-actions"><input ref={sharedNameInputRef} id="shared-guest-name" value={sharedGuestName} maxLength={30} placeholder="例如：小明" aria-required={sharedNameRequired} onChange={(event) => { sharedGuestNameDirtyRef.current = true; setSharedGuestName(event.target.value); }} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); void saveSharedGuestName(); } }} disabled={sharedGuestSaving} /><button type="button" onClick={() => void saveSharedGuestName()} disabled={sharedGuestSaving || !sharedGuestName.trim() || sharedGuestName.trim() === "朋友"}>{sharedGuestSaving ? "保存中…" : "确认称呼"}</button></div>
                </div>
              )}
              <div className="shared-dinner-selections" aria-label="大家点的菜">
                <header><div><small>这桌的点菜清单</small><h3>大家点了什么</h3></div><span>合计 {sharedDinner.aggregate.length} 道菜 · {sharedAggregatePortionCount} 份</span></header>
                <div className="shared-guest-grid">{sharedDinner.guests.map((guest) => {
                  const items = sharedDinner.selections.find((selection) => selection.guestId === guest.id)?.items || [];
                  return <article className="shared-guest-card" key={guest.id}>
                    <div className="shared-guest-card-title"><strong>{guest.displayName}</strong>{guest.id === sharedDinner.guestId && <em>我</em>}<small>{items.reduce((sum, item) => sum + item.quantity, 0)} 份</small></div>
                    {items.length ? <ul>{items.map((item) => <li key={item.dishId}><span>{allDishes.find((dish) => dish.id === item.dishId)?.name || "已下架菜品"}</span><div className="shared-guest-item-right"><b>× {item.quantity}</b>{isSharedChef && !sharedDinner.orderToken && <button type="button" className="shared-chef-remove-btn" disabled={chefSharedBusy} onClick={() => void chefRemoveSharedGuestDish(activeInvite.token, guest.id, item.dishId)} aria-label={`移除${guest.displayName}选的菜`}>×</button>}</div></li>)}</ul> : <p>还没有选菜</p>}
                  </article>;
                })}</div>
                {!sharedDinner.guests.length && <p>{isSharedChef ? "还没有朋友加入，你可以直接从下方菜单先帮这桌选几道菜。" : "还没有朋友加入。确认称呼后，就可以挑想吃的菜了。"}</p>}
                {!isSharedChef && <p className="shared-dinner-chef-note">朋友只负责选菜，整桌菜单由主厨统一提交。</p>}
              </div>
              {(isSharedChef || guestSubmitUnlocked) && !sharedDinner.orderToken && <button className="shared-submit-unlocked" type="button" onClick={openCheckout} disabled={!kitchenOpen || (!isSharedChef && (sharedNameRequired || !sharedDinner.guestToken)) || !sharedDinner.aggregate.length}>{isSharedChef ? "主厨确认并提交这桌菜单" : "提交这桌菜单"}<span>→</span></button>}
              {sharedDinner.orderToken && <a className="shared-dinner-progress" href={`/order/${sharedDinner.orderToken}`}>这桌已送进厨房 · 查看实时进度与主厨菜单 →</a>}
            </section>}

            {brandedInvite && brandedInvite.recommendedDishIds.length > 0 && <div className="recommended-combo"><span>主厨搭配</span><strong>如果不想纠结，就从这几道开始</strong><div>{brandedInvite.recommendedDishIds.map((id) => dishCatalog.find((dish) => dish.id === id)).filter(Boolean).map((dish) => <button type="button" key={dish!.id} disabled={menuSelectionDisabled} onClick={() => updateQuantity(dish!.id, 1)}>{dish!.name}<i>＋</i></button>)}</div></div>}

            {isMenuFiltering && (
              <div className="v2-filter-status">
                <span>当前筛选共找到 {searchedDishes.length} 道菜</span>
                <button type="button" onClick={() => { setMenuSearchQuery(""); setMenuDietaryFilter(""); }}>清空筛选</button>
              </div>
            )}

            {activeCategory === "全部" && !menuSearchQuery.trim() && recommendedDishes.length > 0 && (
              <section className="v2-featured-section" aria-labelledby="v2-featured-title">
                <div className="v2-section-head">
                  <div>
                    <span>CHEF&apos;S SIGNATURE</span>
                    <h2 id="v2-featured-title">主厨推荐</h2>
                  </div>
                  <small>共 {recommendedDishes.length} 道招牌</small>
                </div>
                <div className="v2-featured-bento">
                  {(() => {
                    const heroDish = recommendedDishes[0];
                    const heroQty = isSharedChef ? (sharedDishTotals.get(heroDish.id) || 0) : (cart[heroDish.id] || 0);
                    const heroTags = cleanGuestDietaryTags(heroDish.dietary).slice(0, 3);
                    const subDishes = featuredExpanded ? recommendedDishes.slice(1) : recommendedDishes.slice(1, 3);
                    return (
                      <>
                        <article className={`v2-bento-hero${heroQty ? " selected" : ""}${heroDish.soldOut ? " sold-out" : ""}`}>
                          <div className={`v2-bento-hero-media tone-${heroDish.tone}`}>
                            {heroDish.imageUrl ? (
                              <button type="button" className="dish-image-trigger" onClick={(event) => openDishLightbox(heroDish, event.currentTarget)} aria-label={`查看${heroDish.name}大图`}>
                                <img src={dishThumbnailUrl(heroDish.imageUrl)} loading="eager" decoding="async" style={dishImageStyle(heroDish.imagePosition)} alt={heroDish.name} />
                                <span className="dish-image-zoom" aria-hidden="true">⌕</span>
                              </button>
                            ) : <span className="v2-emoji-placeholder">{heroDish.emoji}</span>}
                            <span className="v2-chef-badge">{heroDish.soldOut ? "今日售罄" : "主厨招牌 TOP 1"}</span>
                          </div>
                          <div className="v2-bento-hero-body">
                            <div className="v2-bento-hero-copy">
                              <h3>{heroDish.name}</h3>
                              <p>{heroDish.slogan || heroDish.description}</p>
                              {renderSharedDishSelections(heroDish.id)}
                              {heroTags.length > 0 && <div className="v2-dish-tags">{heroTags.map((tag) => <span key={tag}>{tag}</span>)}</div>}
                            </div>
                            <div className="v2-card-action">
                              {heroQty > 0 ? (
                                <div className="v2-stepper" aria-label={`${heroDish.name}已选 ${heroQty} 份`}>
                                  <button type="button" onClick={() => updateQuantity(heroDish.id, -1)} aria-label={`减少${heroDish.name}`}>−</button>
                                  <strong>{heroQty}</strong>
                                  <button type="button" onClick={() => updateQuantity(heroDish.id, 1)} aria-label={`增加${heroDish.name}`}>＋</button>
                                </div>
                              ) : (
                                <button type="button" className="v2-add-btn" disabled={heroDish.soldOut || menuSelectionDisabled} onClick={() => updateQuantity(heroDish.id, 1)}>
                                  {heroDish.soldOut ? "已售罄" : menuReadOnly ? "仅浏览" : "＋ 点这道"}
                                </button>
                              )}
                            </div>
                          </div>
                        </article>

                        {subDishes.length > 0 && (
                          <div className="v2-bento-sub-grid">
                            {subDishes.map((dish) => {
                              const qty = isSharedChef ? (sharedDishTotals.get(dish.id) || 0) : (cart[dish.id] || 0);
                              const tags = cleanGuestDietaryTags(dish.dietary).slice(0, 2);
                              return (
                                <article className={`v2-bento-sub-card${qty ? " selected" : ""}${dish.soldOut ? " sold-out" : ""}`} key={`bento-${dish.id}`}>
                                  <div className={`v2-bento-sub-media tone-${dish.tone}`}>
                                    {dish.imageUrl ? (
                                      <button type="button" className="dish-image-trigger" onClick={(event) => openDishLightbox(dish, event.currentTarget)} aria-label={`查看${dish.name}大图`}>
                                        <img src={dishThumbnailUrl(dish.imageUrl)} loading="lazy" decoding="async" style={dishImageStyle(dish.imagePosition)} alt={dish.name} />
                                        <span className="dish-image-zoom" aria-hidden="true">⌕</span>
                                      </button>
                                    ) : <span className="v2-emoji-placeholder">{dish.emoji}</span>}
                                    <span className="v2-chef-badge compact">{dish.soldOut ? "售罄" : "主厨推荐"}</span>
                                  </div>
                                  <div className="v2-bento-sub-body">
                                    <div>
                                      <h4>{dish.name}</h4>
                                      <p>{dish.slogan || dish.description}</p>
                                      {renderSharedDishSelections(dish.id)}
                                    </div>
                                    <div className="v2-bento-sub-foot">
                                      <div className="v2-dish-tags">{tags.map((tag) => <span key={tag}>{tag}</span>)}</div>
                                      {qty > 0 ? (
                                        <div className="v2-stepper compact" aria-label={`${dish.name}已选 ${qty} 份`}>
                                          <button type="button" onClick={() => updateQuantity(dish.id, -1)} aria-label={`减少${dish.name}`}>−</button>
                                          <strong>{qty}</strong>
                                          <button type="button" onClick={() => updateQuantity(dish.id, 1)} aria-label={`增加${dish.name}`}>＋</button>
                                        </div>
                                      ) : (
                                        <button type="button" className="v2-add-btn compact" disabled={dish.soldOut || menuSelectionDisabled} onClick={() => updateQuantity(dish.id, 1)} aria-label={`添加${dish.name}`}>
                                          {dish.soldOut ? "售罄" : menuReadOnly ? "看" : "＋"}
                                        </button>
                                      )}
                                    </div>
                                  </div>
                                </article>
                              );
                            })}
                          </div>
                        )}
                      </>
                    );
                  })()}
                </div>
                {recommendedDishes.length > 3 && (
                  <button type="button" className="v2-expand-featured-btn" onClick={() => setFeaturedExpanded((current) => !current)}>
                    {featuredExpanded ? "收起部分主厨推荐 ↑" : `展开其余 ${recommendedDishes.length - 3} 道主厨推荐 ↓`}
                  </button>
                )}
              </section>
            )}

            <section className="v2-menu-section" aria-label="按分类点菜">
              <div className="v2-section-head">
                <div>
                  <span>MENU BY CATEGORY</span>
                  <h2>{activeCategory === "全部" ? "按分类点菜" : activeCategory}</h2>
                </div>
                <small>共 {filteredDishes.length} 道菜</small>
              </div>

              {!allDishes.length && (
                <p className="v2-empty-state" role="status">
                  {menuLoadState === "loading" ? "正在加载菜单…" : menuLoadState === "error" ? "菜单暂时无法加载，请刷新重试。" : "主厨暂时没有上架菜品，稍后再来看看。"}
                </p>
              )}

              {allDishes.length > 0 && categorizedMenuGroups.length === 0 && (
                <div className="menu-empty-filter">
                  <p>没有找到符合条件的菜品</p>
                  <button type="button" onClick={() => { setMenuSearchQuery(""); setMenuDietaryFilter(""); setActiveCategory("全部"); }}>查看全部菜品</button>
                </div>
              )}

              <div className="v2-category-groups">
                {categorizedMenuGroups.map((group) => {
                  const isCollapsed = activeCategory === "全部" && Boolean(collapsedMenuCategories[group.name]);
                  return (
                    <div className="v2-category-group" key={group.name}>
                      <div className="v2-category-group-head">
                        <h3>
                          {managedCategoryEmoji[group.name] || categoryEmoji[group.name] || ""} {group.name}
                          <small> ({group.dishes.length})</small>
                        </h3>
                        {activeCategory === "全部" && (
                          <button type="button" onClick={() => toggleMenuCategoryCollapse(group.name)}>
                            {isCollapsed ? "展开 ↓" : "收起 ↑"}
                          </button>
                        )}
                      </div>
                      {!isCollapsed && (
                        <div className="v2-dish-grid">
                          {group.dishes.map((dish) => {
                            const quantity = isSharedChef ? (sharedDishTotals.get(dish.id) || 0) : (cart[dish.id] || 0);
                            const tags = cleanGuestDietaryTags(dish.dietary).slice(0, 3);
                            return (
                              <article className={`v2-dish-card${quantity ? " selected" : ""}${dish.soldOut ? " sold-out" : ""}`} key={`${group.name}-${dish.id}`}>
                                <div className={`v2-dish-thumb tone-${dish.tone}`}>
                                  {dish.imageUrl ? (
                                    <button type="button" className="dish-image-trigger" onClick={(event) => openDishLightbox(dish, event.currentTarget)} aria-label={`查看${dish.name}大图`}>
                                      <img src={dishThumbnailUrl(dish.imageUrl)} loading="lazy" decoding="async" style={dishImageStyle(dish.imagePosition)} alt={dish.name} />
                                      <span className="dish-image-zoom" aria-hidden="true">⌕</span>
                                    </button>
                                  ) : <span className="v2-emoji-placeholder">{dish.emoji}</span>}
                                  {(dish.soldOut || dish.featured) && (
                                    <b className="v2-thumb-badge">{dish.soldOut ? "售罄" : "推荐"}</b>
                                  )}
                                </div>
                                <div className="v2-dish-info">
                                  <h4>{dish.name}</h4>
                                  <p>{dish.slogan || dish.description}</p>
                                  {renderSharedDishSelections(dish.id)}
                                  <div className="v2-dish-foot">
                                    <div className="v2-dish-tags">{tags.map((tag) => <span key={tag}>{tag}</span>)}</div>
                                    {quantity > 0 ? (
                                      <div className="v2-stepper compact" aria-label={`${dish.name}已选 ${quantity} 份`}>
                                        <button type="button" onClick={() => updateQuantity(dish.id, -1)} aria-label={`减少${dish.name}`}>−</button>
                                        <strong>{quantity}</strong>
                                        <button type="button" onClick={() => updateQuantity(dish.id, 1)} aria-label={`增加${dish.name}`}>＋</button>
                                      </div>
                                    ) : (
                                      <button type="button" className="v2-add-btn compact" disabled={dish.soldOut || menuSelectionDisabled} onClick={() => updateQuantity(dish.id, 1)} aria-label={`添加${dish.name}`}>
                                        {dish.soldOut ? "售罄" : menuReadOnly ? "看" : "＋"}
                                      </button>
                                    )}
                                  </div>
                                </div>
                              </article>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>

            {!inviteLoading && initialInviteToken && !activeInvite && <div className="invite-loading"><strong>这份邀请暂时不能点菜</strong><p>可能饭局已经结束，可以问问阿德下一顿什么时候开席。</p></div>}
          </div>

          {(kitchenOpen || isSharedChef) && (isSharedInvite ? (sharedAggregatePortionCount > 0 || Object.keys(cart).length > 0) : Object.keys(cart).length > 0) && (
            <button className="floating-cart" onClick={() => setCartOpen(true)}>
              <span className="cart-icon">{isSharedInvite ? sharedAggregatePortionCount : cartCount}</span><span><small>{isSharedChef ? "主厨管理模式" : activeInvite?.mode === "shared" ? "这桌正在一起选" : "这顿有着落了"}</small><strong>{activeInvite?.mode === "shared" ? `${sharedAggregateItems.length} 道菜 · 共 ${sharedAggregatePortionCount} 份` : `${cartItems.length} 道菜 · 共 ${cartCount} 份`}</strong></span><b>{isSharedChef ? "调整并提交菜单" : isSharedInvite ? "查看全桌已选" : "去确认菜单"} <i>→</i></b>
            </button>
          )}
        </div>
      )}

      <DishLightbox dish={imageLightboxDish} aspect={imageLightboxAspect} onClose={closeDishLightbox} />

      {cartOpen && (
        <div className="overlay" onMouseDown={(event) => event.target === event.currentTarget && setCartOpen(false)}>
          <aside className="cart-drawer" role="dialog" aria-modal="true" aria-label="已选菜单">
            <button className="close" onClick={() => setCartOpen(false)} aria-label="关闭">×</button>
            <span className="eyebrow">{isSharedChef ? "CHEF TABLE CONTROL" : "YOUR HAPPY LITTLE MENU"}</span><h2>{isSharedChef ? "这桌汇总菜单" : "这顿想吃这些"}</h2>
            {isSharedChef ? (
              <div className="cart-lines">{sharedAggregateItems.map((item) => <div key={item.dishId}><span className="mini-emoji">{item.dish.imageUrl ? <img src={dishThumbnailUrl(item.dish.imageUrl)} loading="lazy" decoding="async" alt="" /> : item.dish.emoji}</span><span><strong>{item.dish.name}</strong></span><div><button type="button" disabled={chefSharedBusy} onClick={() => updateQuantity(item.dishId, -1)} aria-label={`减少${item.dish.name}`}><span className="control-mark minus" aria-hidden="true" /></button><b>{item.quantity}</b><button type="button" disabled={chefSharedBusy} onClick={() => updateQuantity(item.dishId, 1)} aria-label={`增加${item.dish.name}`}><span className="control-mark plus" aria-hidden="true" /></button></div></div>)}</div>
            ) : (
              <>
                <div className="cart-lines">{cartItems.map((item) => <div key={item.id}><span className="mini-emoji">{item.imageUrl ? <img src={dishThumbnailUrl(item.imageUrl)} loading="lazy" decoding="async" alt="" /> : item.emoji}</span><span><strong>{item.name}</strong></span><div><button type="button" onClick={() => updateQuantity(item.id, -1)} aria-label={`减少${item.name}`}><span className="control-mark minus" aria-hidden="true" /></button><b>{item.quantity}</b><button type="button" onClick={() => updateQuantity(item.id, 1)} aria-label={`增加${item.name}`}><span className="control-mark plus" aria-hidden="true" /></button></div></div>)}</div>
                {activeInvite?.mode === "shared" && sharedDinner && <div className="shared-cart-summary"><strong>大家合计</strong>{sharedAggregateItems.map((item) => <span key={item.dishId}>{item.dish.name} × {item.quantity}</span>)}</div>}
                {Object.entries(cart).filter(([id]) => !allDishes.some(dish => dish.id === id)).map(([id, quantity]) => <div key={id}>已下架菜品（{quantity} 份）<button type="button" onClick={() => updateQuantity(id, -quantity)}>移除</button></div>)}
              </>
            )}
            <p className="cart-hint">{isSharedChef ? "你可以直接增减或移除这桌的菜品，确认无误后点击下方按钮提交成单。" : activeInvite?.mode === "shared" ? "大家的选择会实时汇总到这桌菜单中。" : "眼光不错呀。提交后我会和你确认时间，再认真去买菜。"}</p>
            {(activeInvite?.mode !== "shared" || (isSharedChef && !sharedDinner?.orderToken)) && (
              <button className="primary-button" disabled={isSharedChef && (!kitchenOpen || !sharedAggregateItems.length)} onClick={openCheckout}>
                {isSharedChef ? "主厨确认并提交菜单" : "把这顿饭约起来"} <span>→</span>
              </button>
            )}
            {activeInvite?.mode !== "shared" && (
              <button
                type="button"
                className="cart-passcode-link"
                onClick={() => {
                  setCartOpen(false);
                  setPasscodeModalOpen(true);
                }}
              >
                和朋友凑一桌？输入 4 位日期暗号合并菜单 →
              </button>
            )}
          </aside>
        </div>
      )}

      {passcodeModalOpen && (() => {
        const preview = parseDinnerPasscode(passcodeInput);
        return (
          <div className="overlay" onMouseDown={(event) => event.target === event.currentTarget && setPasscodeModalOpen(false)}>
            <form className="checkout-card passcode-dialog" role="dialog" aria-modal="true" aria-label="输入饭局暗号" onSubmit={(event) => void submitDinnerPasscode(event)}>
              <button type="button" className="close" onClick={() => setPasscodeModalOpen(false)} aria-label="关闭">×</button>
              <span className="eyebrow">SHARED DINNER PASSCODE</span>
              <h2>输入饭局暗号</h2>
              <label>
                <span>4 位日期（如 1205）</span>
                <input
                  className="passcode-input"
                  name="passcode"
                  inputMode="numeric"
                  pattern="\d{4}"
                  maxLength={4}
                  autoFocus
                  placeholder="1205"
                  value={passcodeInput}
                  onChange={(event) => setPasscodeInput(event.target.value.replace(/\D/g, "").slice(0, 4))}
                  required
                />
              </label>
              {(preview || passcodeInput.length === 4) && (
                <p className={`passcode-preview${preview ? " valid" : ""}`}>
                  {preview ? `${preview.monthDayLabel}（${preview.mealDate}）` : "无效日期，请重新输入"}
                </p>
              )}
              <button type="submit" className="primary-button" disabled={passcodeSubmitting || !preview}>
                {passcodeSubmitting ? "正在进入…" : "进入共享饭局"} <span>→</span>
              </button>
            </form>
          </div>
        );
      })()}

      {checkoutOpen && (
        <div className="overlay checkout-overlay">
          <form className="checkout-card" role="dialog" aria-modal="true" aria-label={isSharedInvite ? "提交全桌菜单" : "确认点菜信息"} onSubmit={submitOrder}>
            <button type="button" className="close" onClick={() => setCheckoutOpen(false)} aria-label="关闭">×</button>
            <span className="eyebrow">ALMOST DINNER TIME</span><h2>{isSharedInvite ? "把大家的选择送进厨房" : "最后，把饭局约起来"}</h2><p>{isSharedInvite ? "将所有朋友已选的菜汇总提交，提交后大家都会进入这桌的实时进度。" : "告诉我谁来、哪天来。你负责期待，我负责好吃。"}</p>
            <label><span>你的称呼</span><input name="customerName" required maxLength={30} placeholder="例如：小林" value={isSharedChef ? "主厨阿德" : isSharedInvite ? currentSharedGuest?.displayName || "" : checkoutDraft.customerName} readOnly={isSharedInvite} onChange={(event) => updateCheckoutField("customerName", event.target.value)} /></label>
            <div className="form-row"><label><span>想哪天吃</span><input name="mealDate" type="date" min={today} value={activeInvite?.mealDate || checkoutDraft.mealDate} onChange={(event) => updateCheckoutField("mealDate", event.target.value)} readOnly={Boolean(activeInvite)} required /></label><label><span>几个人</span><input name="guestCount" type="number" min="1" max="20" value={checkoutDraft.guestCount} onChange={(event) => updateCheckoutField("guestCount", event.target.value)} required /></label></div>
            <label><span>口味或忌口</span><textarea name="note" maxLength={200} placeholder="例如：少辣、不吃香菜，或者任何想说的话…" value={checkoutDraft.note} onChange={(event) => updateCheckoutField("note", event.target.value)} /></label>
            <button className="primary-button" disabled={submitting}>{submitting ? "正在提交…" : `确认点菜 · ${isSharedInvite ? sharedAggregateItems.length : cartItems.length} 道 / ${isSharedInvite ? sharedAggregatePortionCount : cartCount} 份`}<span>→</span></button>
          </form>
        </div>
      )}

      <OrderSuccessDialog open={orderSuccessOpen} progressUrl={orderProgressUrl} onClose={() => setOrderSuccessOpen(false)} />

      {notice && <div className="toast" role="status">{notice}</div>}
      <footer><span>阿德小厨房 · 私房菜单</span><p>愿每顿饭都有热气，也有惦记。</p><div className="footer-links"><a className="icp-record-link" href="https://beian.miit.gov.cn/" target="_blank" rel="noopener noreferrer">京ICP备2026071377号-1</a><Link className="footer-chef-link" href="/chef">主厨工作台</Link></div></footer>
    </main>
  );
}
