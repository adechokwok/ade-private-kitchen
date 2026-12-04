import { and, desc, eq } from "drizzle-orm";
import { ensureDinnerInvitesSchema, ensureMenuLibrary, ensureOrdersSchema, getDb, getSqlite } from "../../../../db";
import { appSettings, customDishes, dinnerInvites, orders } from "../../../../db/schema";
import { withDataWrite } from "../../../../storage/maintenance";
import { kitchenDate, parseDinnerPasscode } from "../../../kitchen-domain";

const parseList = (value: string) => {
  try {
    return JSON.parse(value);
  } catch {
    return [];
  }
};

function presentInvite(row: typeof dinnerInvites.$inferSelect) {
  return {
    ...row,
    dishIds: parseList(row.dishIds),
    recommendedDishIds: parseList(row.recommendedDishIds),
    active: Boolean(row.active),
    mode: row.mode || "shared",
  };
}

async function handlePOST(request: Request) {
  try {
    const payload = await request.json() as { passcode?: unknown };
    const raw = typeof payload.passcode === "string" ? payload.passcode : typeof payload.passcode === "number" ? String(payload.passcode) : "";
    const parsed = parseDinnerPasscode(raw, kitchenDate());
    if (!parsed) {
      return Response.json({ error: "请输入有效的 4 位日期暗号（例如 1205）" }, { status: 400 });
    }

    await Promise.all([ensureDinnerInvitesSchema(), ensureMenuLibrary(), ensureOrdersSchema()]);

    // Single synchronous SQLite transaction guarantees concurrent guests
    // entering the same 4-digit passcode create at most one active shared dinner.
    return getSqlite().transaction(() => {
      const db = getDb();
      const candidates = db
        .select()
        .from(dinnerInvites)
        .where(and(eq(dinnerInvites.mode, "shared"), eq(dinnerInvites.active, 1), eq(dinnerInvites.passcode, parsed.passcode)))
        .orderBy(desc(dinnerInvites.createdAt))
        .all();

      for (const candidate of candidates) {
        if (!candidate.sharedOrderId) {
          return Response.json({ invite: presentInvite(candidate), created: false });
        }
        const linked = db.select().from(orders).where(eq(orders.id, candidate.sharedOrderId)).get();
        if (linked && !linked.archivedAt && !["done", "cancelled"].includes(linked.status)) {
          return Response.json({ invite: presentInvite(candidate), created: false });
        }
      }

      const kitchen = db.select().from(appSettings).where(eq(appSettings.key, "kitchen_open_v1")).get();
      if (kitchen?.value === "closed") {
        return Response.json({ error: "阿德今天休息，暂不能新建暗号饭局，等绿灯亮起再来吧" }, { status: 409 });
      }

      const activeDishes = db.select({ id: customDishes.id }).from(customDishes).where(eq(customDishes.active, 1)).all();
      const dishIds = activeDishes.map((dish) => dish.id);
      if (!dishIds.length) {
        return Response.json({ error: "主厨暂时没有上架菜品，稍后再试" }, { status: 409 });
      }

      const id = crypto.randomUUID();
      const token = crypto.randomUUID().replaceAll("-", "");
      const title = `共享饭局 · ${parsed.monthDayLabel}`;
      const invite = db
        .insert(dinnerInvites)
        .values({
          id,
          token,
          title,
          message: "",
          mealDate: parsed.mealDate,
          theme: "warm",
          mode: "shared",
          passcode: parsed.passcode,
          dishIds: JSON.stringify(dishIds),
          recommendedDishIds: "[]",
          active: 1,
          updatedAt: new Date().toISOString(),
        })
        .returning()
        .get();

      return Response.json({ invite: presentInvite(invite), created: true }, { status: 201 });
    })();
  } catch {
    return Response.json({ error: "进入暗号饭局失败，请稍后重试" }, { status: 400 });
  }
}

export async function POST(...args: Parameters<typeof handlePOST>) {
  return withDataWrite(() => handlePOST(...args));
}
