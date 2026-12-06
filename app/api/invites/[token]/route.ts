import { withDataWrite } from "../../../../storage/maintenance";
import { createHash } from "node:crypto";
import { and, asc, eq } from "drizzle-orm";
import { ensureDinnerInvitesSchema, ensureMenuLibrary, ensureOrdersSchema, getDb, getSqlite } from "../../../../db";
import { appSettings, customDishes, dinnerInviteGuests, dinnerInviteSelections, dinnerInvites, dinnerJournals, menuCategories, orders } from "../../../../db/schema";

import { validMealDate } from "../../../kitchen-domain";
import { isChefRequest } from "../../../chef-auth";

const parseList = (value: string) => { try { return JSON.parse(value); } catch { return []; } };
const afterOrderUpdates = (order: { statusUpdatedAt: string; dishesUpdatedAt: string; publishedMenuUpdatedAt: string }) => {
  const latest = Math.max(0, ...[order.statusUpdatedAt, order.dishesUpdatedAt, order.publishedMenuUpdatedAt].map((value) => Date.parse(value) || 0));
  return new Date(Math.max(Date.now(), latest + 1)).toISOString();
};
const chefGuestTokenFor = (inviteId: string) => `chef-${inviteId}`;

function buildSharedSnapshot(
  db: ReturnType<typeof getDb>,
  invite: { id: string; sharedOrderId: string },
  guestToken: string,
  isChef: boolean,
) {
  const guests = db.select().from(dinnerInviteGuests).where(eq(dinnerInviteGuests.inviteId, invite.id)).all();
  const selectionRows = db.select().from(dinnerInviteSelections).where(eq(dinnerInviteSelections.inviteId, invite.id)).all();
  const selections = guests.map((guest) => ({
    guestId: guest.id,
    displayName: guest.displayName,
    items: selectionRows.filter((item) => item.guestId === guest.id && item.quantity > 0).map((item) => ({ dishId: item.dishId, quantity: item.quantity })),
  }));
  const aggregate = new Map<string, number>();
  selectionRows.forEach((item) => { if (item.quantity > 0) aggregate.set(item.dishId, (aggregate.get(item.dishId) || 0) + item.quantity); });
  const orderToken = invite.sharedOrderId
    ? db.select({ guestToken: orders.guestToken }).from(orders).where(eq(orders.id, invite.sharedOrderId)).get()?.guestToken || ""
    : "";
  return {
    mode: "shared" as const,
    guests: guests.map((guest) => ({ id: guest.id, displayName: guest.displayName })),
    selections,
    aggregate: Array.from(aggregate, ([dishId, quantity]) => ({ dishId, quantity })),
    guestToken,
    guestId: guests.find((guest) => guest.guestToken === guestToken)?.id || "",
    orderToken,
    isChef,
  };
}

export async function GET(_request: Request, context: { params: Promise<{ token: string }> }) {
  const { token } = await context.params;
  if (!/^(?:[a-f0-9]{20}|[a-f0-9]{32})$/i.test(token)) return Response.json({ error: "邀请链接无效" }, { status: 404 });
  await Promise.all([ensureDinnerInvitesSchema(), ensureMenuLibrary(), ensureOrdersSchema()]);
  const [invite] = await getDb().select().from(dinnerInvites).where(and(eq(dinnerInvites.token, token), eq(dinnerInvites.active, 1))).limit(1);
  if (!invite) return Response.json({ error: "这份邀请已结束或不存在" }, { status: 404 });
  if (invite.sharedOrderId) {
    const linked = getDb().select().from(orders).where(eq(orders.id, invite.sharedOrderId)).get();
    if (!linked || linked.archivedAt || ["done", "cancelled"].includes(linked.status)) return Response.json({ error: "这场饭局已结束" }, { status: 410 });
  }
  const rows = await getDb().select().from(customDishes).where(eq(customDishes.active, 1)).orderBy(asc(customDishes.sortOrder), asc(customDishes.createdAt));
  const categories = await getDb().select().from(menuCategories).orderBy(asc(menuCategories.sortOrder), asc(menuCategories.createdAt));
  const categoryOrder = new Map(categories.map(category => [category.name, category.sortOrder]));
  rows.sort((left, right) => (categoryOrder.get(left.category) ?? Number.MAX_SAFE_INTEGER) - (categoryOrder.get(right.category) ?? Number.MAX_SAFE_INTEGER) || left.sortOrder - right.sortOrder || left.createdAt.localeCompare(right.createdAt));
  const ids = invite.mode === "shared" ? rows.map((dish) => dish.id) : parseList(invite.dishIds) as string[];
  const dishes = rows.filter((dish) => ids.includes(dish.id) && dish.available).map((dish) => ({
    sortOrder: dish.sortOrder, id: dish.id, name: dish.name, category: dish.category, description: dish.description, slogan: dish.slogan, imageUrl: dish.imageUrl,
    imagePosition: dish.imagePosition, featured: Boolean(dish.featured), available: Boolean(dish.available), soldOut: Boolean(dish.soldOut),
    dietary: parseList(dish.dietary), emoji: "🍽️", tone: "custom", flavor: "", minutes: 0, baseServings: 4, ingredients: [], steps: [], source: "", active: true, isCustom: true,
  }));
  const journalRows = await getDb().select().from(dinnerJournals).where(eq(dinnerJournals.inviteId, invite.id)).limit(1);
  const journal = journalRows[0] ? { ...journalRows[0], imageUrls: parseList(journalRows[0].imageUrls) } : null;
  const configuredRecommended = parseList(invite.recommendedDishIds) as string[];
  const recommendedDishIds = invite.mode === "shared"
    ? rows.filter((dish) => ids.includes(dish.id) && dish.featured).map((dish) => dish.id)
    : configuredRecommended;
  const featuredOrderRow = await getDb().select().from(appSettings).where(eq(appSettings.key, "featured_dish_order_v1")).limit(1);
  const featuredOrder = (parseList(featuredOrderRow[0]?.value || "[]") as unknown[]).filter((v): v is string => typeof v === "string" && v.length > 0);
  const response: Record<string, unknown> = { invite: { ...invite, dishIds: ids, recommendedDishIds, active: true }, dishes, journal, categories, featuredOrder };
  if (invite.mode === "shared") {
    const guestToken = new URL(_request.url).searchParams.get("guestToken") || "";
    response.shared = buildSharedSnapshot(getDb(), invite, guestToken, isChefRequest(_request));
  }
  const etag = `W/\"invite-${createHash("sha256").update(JSON.stringify(response)).digest("base64url").slice(0, 24)}\"`;
  if (_request.headers.get("if-none-match") === etag) return new Response(null, { status: 304, headers: { etag } });
  return Response.json(response, { headers: { etag, "cache-control": "private, no-cache" } });
}

async function handlePOST(request: Request, context: { params: Promise<{ token: string }> }) {
  const { token } = await context.params;
  if (!/^(?:[a-f0-9]{20}|[a-f0-9]{32})$/i.test(token)) return Response.json({ error: "邀请链接无效" }, { status: 404 });
  try {
    const payload = await request.json() as Record<string, unknown>;
    await Promise.all([ensureDinnerInvitesSchema(), ensureMenuLibrary(), ensureOrdersSchema()]);
    // All reads and writes use a single synchronous SQLite transaction. No second
    // submission can claim an order or overwrite its notes between awaits.
    return getSqlite().transaction(() => {
      const db = getDb();
      const invite = db.select().from(dinnerInvites).where(eq(dinnerInvites.token, token)).get();
      if (!invite || !invite.active || invite.mode !== "shared") return Response.json({ error: "这场共享饭局已结束或不存在" }, { status: 409 });
      const existing = invite.sharedOrderId ? db.select().from(orders).where(eq(orders.id, invite.sharedOrderId)).get() : undefined;
      if (invite.sharedOrderId && (!existing || existing.archivedAt || ["done", "cancelled"].includes(existing.status))) return Response.json({ error: "这场饭局已结束，不能再加菜" }, { status: 409 });
      const action = typeof payload.action === "string" ? payload.action : "join";
      if (!["join", "set-selection", "submit", "leave", "chef-set-dish-total", "chef-set-guest-selection"].includes(action)) return Response.json({ error: "无效的操作" }, { status: 400 });
      const isChef = isChefRequest(request);
      const isChefEdit = action === "chef-set-dish-total" || action === "chef-set-guest-selection";
      if (isChefEdit && !isChef) return Response.json({ error: "只有主厨可以调整全桌菜单" }, { status: 401 });
      const chefSubmitting = action === "submit" && isChef;
      const kitchen = db.select().from(appSettings).where(eq(appSettings.key, "kitchen_open_v1")).get();
      if (action !== "join" && action !== "leave" && !isChefEdit && kitchen?.value === "closed") return Response.json({ error: "阿德今天休息，等绿灯亮起再来点菜吧" }, { status: 409 });
      let guestToken = typeof payload.guestToken === "string" ? payload.guestToken : "";

      if (action === "leave") {
        if (invite.sharedOrderId) {
          return Response.json({ error: "这桌菜单已经提交进厨房，不能再退出了" }, { status: 409 });
        }
        const leavingGuest = guestToken
          ? db.select().from(dinnerInviteGuests).where(and(eq(dinnerInviteGuests.inviteId, invite.id), eq(dinnerInviteGuests.guestToken, guestToken))).get()
          : undefined;
        if (leavingGuest) {
          db.delete(dinnerInviteSelections).where(and(eq(dinnerInviteSelections.inviteId, invite.id), eq(dinnerInviteSelections.guestId, leavingGuest.id))).run();
          db.delete(dinnerInviteGuests).where(eq(dinnerInviteGuests.id, leavingGuest.id)).run();
        }
        const remainingGuests = db.select({ id: dinnerInviteGuests.id }).from(dinnerInviteGuests).where(eq(dinnerInviteGuests.inviteId, invite.id)).all();
        if (remainingGuests.length === 0) {
          db.delete(dinnerInviteSelections).where(eq(dinnerInviteSelections.inviteId, invite.id)).run();
          db.delete(dinnerInvites).where(eq(dinnerInvites.id, invite.id)).run();
          return Response.json({ ok: true, left: true, deletedDinner: true });
        }
        return Response.json({ ok: true, left: true, deletedDinner: false });
      }

      if (action === "chef-set-dish-total") {
        const dishId = typeof payload.dishId === "string" ? payload.dishId : "";
        const quantity = payload.quantity;
        if (!dishId || typeof quantity !== "number" || !Number.isInteger(quantity) || quantity < 0 || quantity > 20) {
          return Response.json({ error: "菜品数量需为 0–20 份" }, { status: 400 });
        }
        const existingRows = db.select().from(dinnerInviteSelections).where(and(eq(dinnerInviteSelections.inviteId, invite.id), eq(dinnerInviteSelections.dishId, dishId))).all();
        const currentTotal = existingRows.reduce((sum, row) => sum + Math.max(0, row.quantity), 0);
        const chefToken = chefGuestTokenFor(invite.id);
        let chefGuest = db.select().from(dinnerInviteGuests).where(and(eq(dinnerInviteGuests.inviteId, invite.id), eq(dinnerInviteGuests.guestToken, chefToken))).get();

        if (quantity === 0) {
          db.delete(dinnerInviteSelections).where(and(eq(dinnerInviteSelections.inviteId, invite.id), eq(dinnerInviteSelections.dishId, dishId))).run();
        } else if (quantity > currentTotal) {
          const dish = db.select().from(customDishes).where(eq(customDishes.id, dishId)).get();
          if (!dish?.active || !dish.available || dish.soldOut) return Response.json({ error: "这道菜现在暂时不能点，请移除后重试" }, { status: 409 });
          if (!chefGuest) {
            chefGuest = db.insert(dinnerInviteGuests).values({ id: crypto.randomUUID(), inviteId: invite.id, guestToken: chefToken, displayName: "主厨阿德" }).returning().get();
          }
          const chefRow = existingRows.find((row) => row.guestId === chefGuest!.id);
          const nextChefQty = (chefRow?.quantity || 0) + (quantity - currentTotal);
          db.insert(dinnerInviteSelections)
            .values({ id: crypto.randomUUID(), inviteId: invite.id, guestId: chefGuest.id, dishId, quantity: nextChefQty })
            .onConflictDoUpdate({ target: [dinnerInviteSelections.inviteId, dinnerInviteSelections.guestId, dinnerInviteSelections.dishId], set: { quantity: nextChefQty, updatedAt: new Date().toISOString() } })
            .run();
        } else if (quantity < currentTotal) {
          let toReduce = currentTotal - quantity;
          const orderedRows = [...existingRows].sort((a, b) => {
            const aIsChef = chefGuest && a.guestId === chefGuest.id ? 0 : 1;
            const bIsChef = chefGuest && b.guestId === chefGuest.id ? 0 : 1;
            if (aIsChef !== bIsChef) return aIsChef - bIsChef;
            return b.updatedAt.localeCompare(a.updatedAt);
          });
          for (const row of orderedRows) {
            if (toReduce <= 0) break;
            if (row.quantity <= toReduce) {
              db.delete(dinnerInviteSelections).where(eq(dinnerInviteSelections.id, row.id)).run();
              toReduce -= row.quantity;
            } else {
              db.update(dinnerInviteSelections).set({ quantity: row.quantity - toReduce, updatedAt: new Date().toISOString() }).where(eq(dinnerInviteSelections.id, row.id)).run();
              toReduce = 0;
            }
          }
        }
        return Response.json({ ok: true, shared: buildSharedSnapshot(db, invite, guestToken, true) });
      }

      if (action === "chef-set-guest-selection") {
        const targetGuestId = typeof payload.guestId === "string" ? payload.guestId : "";
        const dishId = typeof payload.dishId === "string" ? payload.dishId : "";
        const quantity = payload.quantity;
        if (!targetGuestId || !dishId || typeof quantity !== "number" || !Number.isInteger(quantity) || quantity < 0 || quantity > 10) {
          return Response.json({ error: "菜品数量需为 0–10 份" }, { status: 400 });
        }
        const targetGuest = db.select().from(dinnerInviteGuests).where(and(eq(dinnerInviteGuests.inviteId, invite.id), eq(dinnerInviteGuests.id, targetGuestId))).get();
        if (!targetGuest) return Response.json({ error: "未找到该位参与朋友" }, { status: 404 });
        if (quantity === 0) {
          db.delete(dinnerInviteSelections).where(and(eq(dinnerInviteSelections.inviteId, invite.id), eq(dinnerInviteSelections.guestId, targetGuest.id), eq(dinnerInviteSelections.dishId, dishId))).run();
        } else {
          const dish = db.select().from(customDishes).where(eq(customDishes.id, dishId)).get();
          if (!dish?.active || !dish.available || dish.soldOut) return Response.json({ error: "这道菜现在暂时不能点，请移除后重试" }, { status: 409 });
          db.insert(dinnerInviteSelections)
            .values({ id: crypto.randomUUID(), inviteId: invite.id, guestId: targetGuest.id, dishId, quantity })
            .onConflictDoUpdate({ target: [dinnerInviteSelections.inviteId, dinnerInviteSelections.guestId, dinnerInviteSelections.dishId], set: { quantity, updatedAt: new Date().toISOString() } })
            .run();
        }
        return Response.json({ ok: true, shared: buildSharedSnapshot(db, invite, guestToken, true) });
      }
      let guest = db.select().from(dinnerInviteGuests).where(and(eq(dinnerInviteGuests.inviteId, invite.id), eq(dinnerInviteGuests.guestToken, guestToken))).get();
      if (action === "submit" && !chefSubmitting && (!guest || !guest.displayName.trim() || guest.displayName.trim() === "朋友")) return Response.json({ error: "请先填写并确认自己的称呼，再提交这桌菜单" }, { status: 403 });
      if (!guest && action !== "join" && !chefSubmitting) return Response.json({ error: "请先加入这场饭局" }, { status: 409 });
      const displayName = typeof payload.displayName === "string" ? payload.displayName.trim().slice(0, 30) : action === "submit" && typeof payload.customerName === "string" ? payload.customerName.trim().slice(0, 30) : "";
      if (action === "join" && (!displayName || displayName === "朋友")) return Response.json({ error: "请先填写自己的称呼，再开始点菜" }, { status: 400 });
      if (action === "join" && db.select().from(dinnerInviteGuests).where(eq(dinnerInviteGuests.inviteId, invite.id)).all().some((other) => other.id !== guest?.id && other.displayName.trim().toLocaleLowerCase("zh-CN") === displayName.toLocaleLowerCase("zh-CN"))) return Response.json({ error: "这桌已有相同称呼，请换一个方便大家区分" }, { status: 409 });
      if (!guest && action === "join") {
        guestToken = crypto.randomUUID().replaceAll("-", "");
        guest = db.insert(dinnerInviteGuests).values({ id: crypto.randomUUID(), inviteId: invite.id, guestToken, displayName }).returning().get();
      } else if (guest && action === "join") {
        guest = db.update(dinnerInviteGuests).set({ displayName, updatedAt: new Date().toISOString() }).where(eq(dinnerInviteGuests.id, guest.id)).returning().get();
      }
      if (action === "set-selection") {
        if (!guest || !guest.displayName.trim() || guest.displayName.trim() === "朋友") return Response.json({ error: "请先确认自己的称呼，再开始点菜" }, { status: 409 });
        const dishId = typeof payload.dishId === "string" ? payload.dishId : "";
        const quantity = payload.quantity;
        if (!dishId || typeof quantity !== "number" || !Number.isInteger(quantity) || quantity < 0 || quantity > 10) return Response.json({ error: "菜品数量需为 0–10 份" }, { status: 400 });
        if (quantity === 0) {
          db.delete(dinnerInviteSelections).where(and(eq(dinnerInviteSelections.inviteId, invite.id), eq(dinnerInviteSelections.guestId, guest.id), eq(dinnerInviteSelections.dishId, dishId))).run();
        } else {
          const dish = db.select().from(customDishes).where(eq(customDishes.id, dishId)).get();
          if (!dish?.active || !dish.available || dish.soldOut) return Response.json({ error: "这道菜现在暂时不能点，请移除后重试" }, { status: 409 });
          db.insert(dinnerInviteSelections).values({ id: crypto.randomUUID(), inviteId: invite.id, guestId: guest.id, dishId, quantity }).onConflictDoUpdate({ target: [dinnerInviteSelections.inviteId, dinnerInviteSelections.guestId, dinnerInviteSelections.dishId], set: { quantity, updatedAt: new Date().toISOString() } }).run();
        }
        return Response.json({ ok: true, guestToken });
      }
      if (action === "submit") {
        const rows = db.select().from(dinnerInviteSelections).where(eq(dinnerInviteSelections.inviteId, invite.id)).all();
        const aggregate = new Map<string, number>();
        rows.forEach(item => { if (item.quantity > 0) aggregate.set(item.dishId, (aggregate.get(item.dishId) || 0) + item.quantity); });
        if (!aggregate.size) return Response.json({ error: "请先选几道菜" }, { status: 400 });
        const catalog = db.select().from(customDishes).all();
        const unavailable = [...aggregate.keys()].filter(id => !catalog.some(d => d.id === id && d.active && d.available && !d.soldOut));
        if (unavailable.length) return Response.json({ error: "已选菜品有下架或售罄，请先移除这些菜再提交", unavailableDishIds: unavailable }, { status: 409 });
        const normalized = Array.from(aggregate, ([dishId, quantity]) => ({ dishId, quantity }));
        const dishSnapshot = normalized.map(item => {
          const dish = catalog.find(d => d.id === item.dishId)!;
          return { dishId: dish.id, name: dish.name, baseServings: dish.baseServings, ingredients: parseList(dish.ingredients), steps: parseList(dish.steps), minutes: dish.minutes, recipeSummary: dish.recipeSummary, source: dish.source, difficulty: dish.difficulty };
        });
        const participants = db.select().from(dinnerInviteGuests).where(eq(dinnerInviteGuests.inviteId, invite.id)).all();
        const count = Number(payload.guestCount);
        if (!Number.isInteger(count) || count < 1 || count > 20) return Response.json({ error: "用餐人数需为 1–20 人" }, { status: 400 });
        if (!validMealDate(invite.mealDate)) return Response.json({ error: "请主厨设置有效的饭局日期" }, { status: 400 });
        const incomingNote = typeof payload.note === "string" ? payload.note.trim().slice(0, 200) : "";
        // Keep previously submitted dietary restrictions, including legacy notes.
        const addition = incomingNote ? (guest?.displayName || "主厨") + "：" + incomingNote : "";
        const note = existing?.note ? existing.note.split("\n").includes(addition) || !addition ? existing.note : existing.note + "\n" + addition : addition;
        const dishes = JSON.stringify(normalized);
        const dishesUpdatedAt = existing && (existing.dishes !== dishes || existing.dishSnapshot !== JSON.stringify(dishSnapshot)) ? afterOrderUpdates(existing) : existing?.dishesUpdatedAt || "";
        const values = { customerName: existing?.customerName || "多人饭局（" + participants.map(g => g.displayName).join("、").slice(0, 60) + "）", mealDate: existing?.mealDate || invite.mealDate, guestCount: existing?.guestCount || Math.min(20, Math.max(count, participants.length)), note, dishes, dishSnapshot: JSON.stringify(dishSnapshot), dishesUpdatedAt };
        const order = existing
          ? db.update(orders).set(values).where(eq(orders.id, existing.id)).returning().get()
          : db.insert(orders).values({ ...values, id: crypto.randomUUID(), inviteId: invite.id, guestToken: crypto.randomUUID().replaceAll("-", "") }).returning().get();
        db.update(dinnerInvites).set({ sharedOrderId: order.id, updatedAt: new Date().toISOString() }).where(eq(dinnerInvites.id, invite.id)).run();
        return Response.json({ ok: true, guestToken: guest?.guestToken || "", order, orderToken: order.guestToken });
      }
      return Response.json({ ok: true, guestToken });
    })();
  } catch {
    return Response.json({ error: "饭局保存失败，请稍后重试" }, { status: 400 });
  }
}

export async function POST(...args: Parameters<typeof handlePOST>) { return withDataWrite(() => handlePOST(...args)); }
