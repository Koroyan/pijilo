import "server-only";
import { market } from "@/config/market";
import { lines as series } from "@/config/market-taxonomy";
import { site } from "@/config/site";
import { CHANNEL_LABEL, DELIVERY_LABEL, fmtDateTime, gel, num, ORDER_STATUS_LABEL, REQUEST_STATUS_LABEL, timeAgo } from "@/lib/admin/format";
import { buildSearchIndex, parseQuery, score, searchFilter } from "@/lib/market/search";
import {
  CATEGORIES,
  CATEGORY,
  isCategory,
  requestButtons,
  STATUS_CODE,
  STATUS_ICON as REQUEST_ICON,
  type Category,
  type RequestStatusKey,
} from "@/lib/order-categories";
import { escapeHtml, ownerChat, sendOrderToTelegram, telegram, type Keyboard } from "@/lib/telegram";
import { DAILY_HOUR } from "./bot-runner";
import { getCatalog } from "./catalog";
import { run } from "./db";
import { demandScore, missedSearches, productInterest, salesByProduct, searchCount, tbilisiDay, topSearches } from "./insights";
import { adminLink, orderButtons, orderLines } from "./notify";
import { adminCatalog, findByBarcode, purchaseList, unitsSold, type AdminProduct } from "./products";
import { adminRequestUrl, requestMessage } from "./request-text";
import {
  categoryCounts,
  getRequest,
  listRequests,
  OPEN_STATUSES,
  parseItems,
  parsePhotos,
  requestCategory,
  requestCounts,
  updateRequest,
  type RequestRow,
} from "./requests";
import { readUpload } from "./uploads";
import {
  byChannel,
  getOrder,
  orderCounts,
  orderItems,
  ordersToShip,
  orderStatus,
  setOrderStatus,
  startOfDayIso,
  summary,
  testOrderCount,
  topProducts,
  type OrderRow,
  type OrderStatus,
  type Summary,
} from "./sales";
import { getNotify, getSettings } from "./settings";

/**
 * The owner's Telegram bot — short answers from the shop's own data, only in the owner's chat:
 *   📊 /today  📅 /month  📦 /ship  🧾 /restock  🔥 /demand  ❓ /help  (or the buttons under the typing field);
 *   a product code, barcode or name → price, stock, sales; an order number → the order;
 *   buttons under an order → sent / delivered / undo;
 *   on the live site: the evening summary and last month's summary (runJob).
 * Messages arrive through /api/telegram (bot-runner.ts explains how they get there).
 */

type Chat = { id: number };
type Message = {
  message_id: number;
  date: number;
  chat: Chat;
  text?: string;
  reply_markup?: { inline_keyboard?: { text: string; callback_data?: string; url?: string }[][] };
};
type Callback = { id: string; data?: string; message?: Message };
export type TgUpdate = { update_id?: number; message?: Message; callback_query?: Callback };
type Reply = { text: string; keyboard?: Keyboard };
type Line = string | null | false | undefined;

const join = (lines: Line[]) => lines.filter((l): l is string => typeof l === "string").join("\n");
const H4 = 4 * 3600_000; // Georgia is UTC+4 all year

const MONTHS = ["იანვარი", "თებერვალი", "მარტი", "აპრილი", "მაისი", "ივნისი", "ივლისი", "აგვისტო", "სექტემბერი", "ოქტომბერი", "ნოემბერი", "დეკემბერი"];
const MONTHS_OF = ["იანვრის", "თებერვლის", "მარტის", "აპრილის", "მაისის", "ივნისის", "ივლისის", "აგვისტოს", "სექტემბრის", "ოქტომბრის", "ნოემბრის", "დეკემბრის"];

const BUTTON = {
  orders: "🗂 შეკვეთები",
  today: "📊 დღეს",
  month: "📅 ეს თვე",
  ship: "📦 გასაგზავნი",
  restock: "🧾 შესაკვეთი",
  demand: "🔥 მოთხოვნადი",
  help: "❓ დახმარება",
} as const;
type Command = keyof typeof BUTTON;

/** The buttons under the typing field (they stay there). */
const MENU = {
  keyboard: [
    [{ text: BUTTON.orders }],
    [{ text: BUTTON.today }, { text: BUTTON.month }],
    [{ text: BUTTON.ship }, { text: BUTTON.restock }],
    [{ text: BUTTON.demand }, { text: BUTTON.help }],
  ],
  resize_keyboard: true,
  is_persistent: true,
  input_field_placeholder: "კოდი, სახელი ან შეკვეთის №",
};

const SLASH: Record<string, Command> = {
  orders: "orders",
  requests: "orders",
  today: "today",
  month: "month",
  ship: "ship",
  restock: "restock",
  demand: "demand",
  help: "help",
  start: "help",
};
/** Words typed (or the menu buttons, emoji stripped) → command. */
const WORDS: [RegExp, Command][] = [
  [/^(შეკვეთებ|ყველა შეკვეთა|orders$)/, "orders"],
  [/^დღე/, "today"],
  [/^(ეს )?თვე/, "month"],
  [/^გასაგზავნ/, "ship"],
  [/^შესაკვეთ/, "restock"],
  [/^მოთხოვნად/, "demand"],
  [/^(დახმარება|ბრძანებ|მენიუ)/, "help"],
  [/^(გამარჯობა|სალამი|hi|hello|help|menu|start)$/, "help"],
];

// ───────────────────────────── small helpers ─────────────────────────────

const dayTitle = () => new Intl.DateTimeFormat("ka-GE", { timeZone: "Asia/Tbilisi", weekday: "long", day: "numeric", month: "long" }).format(new Date());
const short = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const eur = (n: number) => `${(Math.round(n * 100) / 100).toFixed(2)} €`;
const margin = (s: Summary) => (s.revenue - s.shipping > 0 ? Math.round((s.profit / (s.revenue - s.shipping)) * 100) : 0);
const change = (now: number, before: number) => (before > 0 ? `${now >= before ? "▲" : "▼"} ${Math.abs(Math.round(((now - before) / before) * 100))}%` : null);
/** Tbilisi midnight on the 1st of a month (m may be -1 or 12: Date.UTC rolls the year over). */
const monthStart = (y: number, m: number) => new Date(Date.UTC(y, m, 1) - H4).toISOString();
const daysIn = (y: number, m: number) => new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
const place = (o: OrderRow) => (o.delivery === "tbilisi" ? "თბილისი" : o.city || DELIVERY_LABEL[o.delivery ?? ""] || "—");
/** "70.950 Black · Model Color · 18 ml" — the series tells apart the many "Black"s. */
const productName = (p: Pick<AdminProduct, "ref" | "name" | "vol" | "line">) => {
  const extra = [series[p.line]?.name.ka, p.vol].filter((s): s is string => Boolean(s)).map(escapeHtml);
  return [`${p.ref ? `<b>${escapeHtml(p.ref)}</b> ` : ""}${escapeHtml(p.name)}`, ...extra].join(" · ");
};

function channels(since: string, until?: string) {
  const out = { online: { revenue: 0, orders: 0 }, store: { revenue: 0, orders: 0 } };
  for (const r of byChannel(since, until)) {
    const c = r.channel === "store" ? out.store : out.online;
    c.revenue += r.revenue;
    c.orders += r.orders;
  }
  const parts = [
    out.online.orders ? `🌐 საიტი ${gel(out.online.revenue)} (${out.online.orders})` : null,
    out.store.orders ? `🏪 მაღაზია ${gel(out.store.revenue)} (${out.store.orders})` : null,
  ].filter(Boolean);
  return parts.length ? parts.join(" · ") : null;
}

/** Revenue, profit, average and channels of a period. */
function periodLines(s: Summary, since: string, until: string | undefined, empty: string): Line[] {
  if (!s.orders) return [`💰 ${empty}`];
  return [
    `💰 შემოსავალი: <b>${gel(s.revenue)}</b> · ${s.orders} გაყიდვა`,
    `📈 მოგება: <b>${gel(s.profit)}</b> · მარჟა ${margin(s)}%`,
    `🧾 საშუალო ჩეკი ${gel(s.aov)} · ${num(s.units)} ცალი`,
    channels(since, until),
  ];
}

function topLines(since: string, until: string | undefined, n: number): Line[] {
  const top = topProducts(since, n, until);
  if (!top.length) return [];
  return [
    "",
    `🏆 <b>ტოპ ${top.length}</b>`,
    ...top.map((t, i) => `${i + 1}. ${t.ref ? `<b>${escapeHtml(t.ref)}</b> ` : ""}${escapeHtml(t.name)} — ${num(t.units)} ც. · ${gel(t.revenue)}`),
  ];
}

const testNote = () =>
  market.payment.testMode && testOrderCount() > 0 ? "\n🧪 <i>გადახდები სატესტო რეჟიმშია — რიცხვებში სატესტო შეკვეთებიც ითვლება.</i>" : null;

const shelf = (p: AdminProduct) => {
  const s = p.stock ?? 0;
  return s > 0 ? `თაროზე ${s}` : s < 0 ? `ჩამოსატანი ${-s}` : "მარაგში არ არის";
};

function stockLine(p: AdminProduct) {
  const s = p.stock ?? 0;
  if (s > 0) return `📦 თაროზე ${s} ც.`;
  if (s < 0) return `⏳ მარაგში არ არის · ${-s} ც. გაყიდულია შეკვეთით`;
  return p.preorder ? "📭 მარაგში არ არის · იყიდება შეკვეთით" : "📭 ამოიწურა";
}

// ───────────────────────────── answers ─────────────────────────────

function today(title = `📊 <b>დღეს</b> · ${dayTitle()}`): Reply {
  const since = startOfDayIso(0);
  const s = summary(since);
  const before = summary(startOfDayIso(1), since);
  const toShip = orderCounts().paid ?? 0;
  const perCategory = categoryCounts();
  const fresh = CATEGORIES.filter((c) => perCategory[c].new);
  const requests = fresh.reduce((n, c) => n + perCategory[c].new, 0);
  const buy = purchaseList();
  const views = [...productInterest(1).values()].reduce((n, v) => n + v.views, 0);
  const searches = searchCount(1);
  return {
    text: join([
      title,
      "",
      s.orders ? `💰 შემოსავალი: <b>${gel(s.revenue)}</b> · ${s.orders} გაყიდვა` : "💰 დღეს ჯერ გაყიდვა არ არის",
      s.orders ? channels(since) : null,
      s.orders ? `📈 მოგება: <b>${gel(s.profit)}</b> · საშუალო ჩეკი ${gel(s.aov)}` : null,
      `🗓 გუშინ: ${gel(before.revenue)} · ${before.orders} გაყიდვა`,
      "",
      toShip ? `📦 გასაგზავნი: <b>${toShip}</b> შეკვეთა → /ship` : "📦 გასაგზავნი შეკვეთა არ არის ✓",
      requests
        ? `🗂 ახალი პერსონალური შეკვეთა: <b>${requests}</b> — ${fresh.map((c) => `${CATEGORY[c].emoji} ${perCategory[c].new}`).join(" · ")} → /orders`
        : null,
      buy.length ? `🧾 მომწოდებლისგან შესაკვეთი: ${buy.length} პროდუქტი · ${buy.reduce((n, l) => n + l.qty, 0)} ც. → /restock` : null,
      views || searches ? `👀 საიტზე დღეს: ${num(views)} ნახვა · ${num(searches)} ძიება` : null,
      testNote(),
    ]),
  };
}

function month(): Reply {
  const local = new Date(Date.now() + H4);
  const y = local.getUTCFullYear();
  const m = local.getUTCMonth();
  const d = local.getUTCDate();
  const start = monthStart(y, m);
  const prevStart = monthStart(y, m - 1);
  const elapsed = Date.now() - Date.parse(start);
  const prevSameEnd = new Date(Math.min(Date.parse(prevStart) + elapsed, Date.parse(start))).toISOString();
  const s = summary(start);
  const prevSame = summary(prevStart, prevSameEnd);
  const prevFull = summary(prevStart, start);
  const pm = (m + 11) % 12;
  const days = daysIn(y, m);
  const pace = d >= 7 && d < days && s.revenue > 0 ? (s.revenue / (elapsed / 86400_000)) * days : 0;
  const delta = change(s.revenue, prevSame.revenue);
  return {
    text: join([
      `📅 <b>${MONTHS[m]}</b> · 1–${d}`,
      "",
      ...periodLines(s, start, undefined, "ამ თვეში ჯერ გაყიდვა არ არის"),
      delta ? `${delta} · ${MONTHS_OF[pm]} 1–${Math.min(d, daysIn(y, m - 1))}: ${gel(prevSame.revenue)}` : null,
      pace ? `🔮 ამ ტემპით თვის ბოლომდე: ~${gel(Math.round(pace))}` : null,
      ...topLines(start, undefined, 3),
      prevFull.orders ? "" : null,
      prevFull.orders ? `${MONTHS[pm]} სულ: ${gel(prevFull.revenue)} · მოგება ${gel(prevFull.profit)}` : null,
      testNote(),
    ]),
  };
}

function ship(): Reply {
  const { rows, count, sum } = ordersToShip(10);
  if (!count) return { text: "📦 გასაგზავნი შეკვეთა არ არის ✓\n\nახალი გადახდილი შეკვეთა აქ მოვა, ღილაკით „✅ გაგზავნილია“." };
  const catalog = getCatalog();
  const lines: Line[] = [`📦 <b>გასაგზავნი — ${count} შეკვეთა</b> · ${gel(sum)}`, ""];
  rows.forEach((o, i) => {
    // A product sold "to order" that has not come in yet (the same test as the admin order page).
    const waits = orderItems(o.id).some((it) => it.backorder > 0 && !(o.stock_applied && (catalog.byId.get(it.product_id)?.stock ?? 0) >= 0));
    lines.push(
      `${i + 1}. <b>${escapeHtml(o.customer_name || "—")}</b> · ${escapeHtml(place(o))} · ${gel(o.total)}${o.test ? " · 🧪" : ""}`,
      `     <code>${escapeHtml(o.id)}</code> · ${timeAgo(o.paid_at ?? o.created_at)}${waits ? " · ⏳ ელოდება მომწოდებელს" : ""}`,
    );
  });
  if (count > rows.length) lines.push(`… და კიდევ ${count - rows.length} — ყველა ადმინშია`);
  lines.push("", "გასახსნელად დააჭირე შეკვეთას ↓");
  return {
    text: join(lines),
    keyboard: rows.map((o, i) => [{ text: `${i + 1} · ${short(o.customer_name || o.id, 22)} · ${gel(o.total)}`, callback_data: `o:${o.id}` }]),
  };
}

const STATUS_ICON: Record<string, string> = { pending: "⏳", paid: "📦", shipped: "🚚", completed: "🏁", cancelled: "✖️", refunded: "↩️" };

function orderCard(id: string): Reply | null {
  const data = getOrder(id);
  if (!data) return null;
  const o = data.order;
  const link = adminLink(`/admin/orders/${encodeURIComponent(o.id)}`);
  return {
    text: join([
      `${STATUS_ICON[o.status] ?? "🧾"} <b>№ ${escapeHtml(o.id)}</b> · ${ORDER_STATUS_LABEL[o.status] ?? o.status}${o.test ? " · 🧪 სატესტო" : ""}`,
      `${CHANNEL_LABEL[o.channel] ?? o.channel} · ${fmtDateTime(o.created_at)}`,
      "",
      ...(orderLines(o.id) ?? []),
      link ? "" : null,
      link,
    ]),
    keyboard: orderButtons(o.id, o.status),
  };
}

// ── personalized orders (the requests table), by category ──

const requestPrice = (r: RequestRow) => (r.has_quote ? (r.total ? `${gel(r.total)} +` : "შეთანხმებით") : gel(r.total));
const requestsLink = (query: string) =>
  site.url.startsWith("https://") ? `👉 <a href="${site.url}/admin/requests${query.replace(/&/g, "&amp;")}">ადმინში ნახვა</a>` : null;

/** 🗂 Every category with its open / new / total count, and the market's orders to ship. */
function orders(): Reply {
  const counts = categoryCounts();
  const used = CATEGORIES.filter((c) => counts[c].all);
  const open = used.reduce((n, c) => n + counts[c].open, 0);
  const fresh = used.reduce((n, c) => n + counts[c].new, 0);
  const toShip = orderCounts().paid ?? 0;
  return {
    text: join([
      `🗂 <b>შეკვეთები</b>${open ? ` · ღია <b>${open}</b>` : ""}${fresh ? ` · 🆕 ახალი <b>${fresh}</b>` : ""}`,
      "",
      used.length ? "<b>პერსონალური</b> (ღია · სულ)" : "პერსონალური შეკვეთა ჯერ არ არის.",
      ...used.map((c) => {
        const n = counts[c];
        return `${CATEGORY[c].emoji} ${CATEGORY[c].label} — ${n.open ? `<b>${n.open}</b>` : "0"}${n.new ? ` (🆕 ${n.new})` : ""} · ${n.all}`;
      }),
      "",
      `🛒 <b>Vallejo მარკეტი</b> — ${toShip ? `გასაგზავნი <b>${toShip}</b>` : "გასაგზავნი არაა ✓"}`,
      "",
      "აირჩიე კატეგორია ↓",
      requestsLink(""),
    ]),
    keyboard: [
      ...used.map((c) => [
        { text: `${CATEGORY[c].emoji} ${CATEGORY[c].label}${counts[c].open ? ` · ${counts[c].open}` : ""}`, callback_data: `k:${c}` },
      ]),
      ...(open ? [[{ text: `📋 ყველა ღია · ${open}`, callback_data: "k:all" }]] : []),
      [{ text: `📦 მარკეტი · გასაგზავნი${toShip ? ` ${toShip}` : ""}`, callback_data: "c:ship" }],
    ],
  };
}

/** One category's open orders (or its finished ones), newest first, each with a button to its card. */
function categoryList(category: Category | "all", closed = false): Reply {
  const rows = listRequests({ status: closed ? "closed" : "open", category, limit: 10 });
  const counts = requestCounts(category);
  const openCount = OPEN_STATUSES.reduce((n, s) => n + (counts[s] ?? 0), 0);
  const closedCount = (counts.done ?? 0) + (counts.cancelled ?? 0);
  const shown = closed ? closedCount : openCount;
  const name = category === "all" ? "📋 <b>ყველა კატეგორია</b>" : `${CATEGORY[category].emoji} <b>${CATEGORY[category].label}</b>`;
  const lines: Line[] = [`${name} · ${closed ? "დასრულებული" : "ღია"} ${shown}`, ""];
  if (!rows.length) lines.push(closed ? "დასრულებული შეკვეთა ჯერ არ არის." : "ღია შეკვეთა არ არის ✓");
  rows.forEach((r, i) => {
    const item = parseItems(r).find((it) => it.title !== "მიწოდება");
    const kind = category === "all" ? `${CATEGORY[requestCategory(r)].emoji} ` : "";
    lines.push(
      `${i + 1}. ${REQUEST_ICON[r.status as RequestStatusKey] ?? ""} <b>${escapeHtml(r.name || "—")}</b> · ${requestPrice(r)} · ${timeAgo(r.created_at)}`,
      `     ${kind}<code>${escapeHtml(r.id)}</code>${item ? ` · ${escapeHtml(short(`${item.title} · ${item.variant}`, 44))}` : ""}`,
    );
  });
  if (shown > rows.length) lines.push(`… და კიდევ ${shown - rows.length} — ყველა ადმინშია`);
  if (rows.length) lines.push("", "გასახსნელად დააჭირე შეკვეთას ↓");
  lines.push(requestsLink(`?status=${closed ? "all" : "open"}&category=${category}`));
  const other = closed ? openCount : closedCount;
  return {
    text: join(lines),
    keyboard: [
      ...rows.map((r, i) => [
        {
          text: `${i + 1} · ${REQUEST_ICON[r.status as RequestStatusKey] ?? ""} ${short(r.name || r.id, 20)} · ${requestPrice(r)}`,
          callback_data: `r:${r.id}`,
        },
      ]),
      [
        ...(other ? [{ text: closed ? `🟢 ღია · ${other}` : `🗄 დასრულებული · ${other}`, callback_data: closed ? `k:${category}` : `k:${category}:x` }] : []),
        { text: "⬅️ კატეგორიები", callback_data: "k:home" },
      ],
    ],
  };
}

/** The buttons under a card the bot sent: status moves, the admin page, the photos and a refresh. */
function cardKeyboard(r: RequestRow): Keyboard {
  const photos = parsePhotos(r).length;
  return [
    ...requestButtons(r.id, r.status, adminRequestUrl(r.id)),
    [...(photos ? [{ text: `📷 ფოტოები · ${photos}`, callback_data: `p:${r.id}` }] : []), { text: "🔄 განახლება", callback_data: `r:${r.id}:e` }],
  ];
}

/** The buttons under a new-order notification after a status move: the status now (opens the card), then the next moves. */
function noticeKeyboard(r: RequestRow): Keyboard {
  const status = r.status as RequestStatusKey;
  return [
    ...(status !== "new" ? [[{ text: `${REQUEST_ICON[status] ?? ""} ${REQUEST_STATUS_LABEL[status] ?? status} · ბარათი`, callback_data: `r:${r.id}` }]] : []),
    ...requestButtons(r.id, r.status, adminRequestUrl(r.id)),
  ];
}

function requestCard(id: string): Reply | null {
  const r = getRequest(id);
  if (!r) return null;
  return { text: requestMessage(r, "card").text, keyboard: cardKeyboard(r) };
}

/** The customer's photos of an order, as one album (at most 10). */
async function requestPhotos(id: string) {
  const r = getRequest(id);
  if (!r) return "შეკვეთა ვერ მოიძებნა";
  const files = (
    await Promise.all(
      parsePhotos(r)
        .slice(0, 10)
        .map(async (path) => {
          const f = await readUpload(path);
          return f ? new File([new Uint8Array(f.data)], path.split("/").at(-1)!, { type: f.type }) : null;
        }),
    )
  ).filter((f): f is File => f !== null);
  if (!files.length) return "ფოტო ვერ მოიძებნა";
  const c = CATEGORY[requestCategory(r)];
  await sendOrderToTelegram(`${c.emoji} ${c.label} · № <code>${escapeHtml(r.id)}</code>\n#${c.tag} #შეკვეთა`, files);
  return undefined;
}

function restock(): Reply {
  const list = purchaseList();
  const low = getSettings().lowStock;
  const running = adminCatalog()
    .filter((p) => p.stock !== null && p.stock >= 0 && p.stock <= low && !p.hidden)
    .sort((a, b) => (a.stock ?? 0) - (b.stock ?? 0));
  if (!list.length && !running.length) return { text: "🧾 შესაკვეთი არაფერია ✓\n\nშეკვეთით გაყიდული პროდუქტი არ გაქვს და მარაგიც რიგზეა." };
  const units = list.reduce((n, l) => n + l.qty, 0);
  const euros = list.filter((l) => !l.product.custom).reduce((n, l) => n + l.qty * l.product.unitEur, 0);
  const link = adminLink("/admin/purchase");
  return {
    text: join([
      list.length
        ? `🧾 <b>მომწოდებლისგან შესაკვეთი</b> — ${list.length} პროდუქტი · ${units} ც.${euros ? ` · ≈ ${eur(euros)}` : ""}`
        : "🧾 შეკვეთით გაყიდული პროდუქტი არ არის ✓",
      list.length ? "<i>გაიყიდა საიტზე, მარაგში არ იყო — მყიდველები ელოდებიან.</i>" : null,
      ...list.slice(0, 25).map((l) => `• ${productName(l.product)} × <b>${l.qty}</b>`),
      list.length > 25 ? `… და კიდევ ${list.length - 25}` : null,
      ...(running.length
        ? [
            "",
            `⚠️ <b>მარაგი იწურება</b> (${low} ც. ან ნაკლები)`,
            ...running.slice(0, 12).map((p) => `• ${productName(p)} — ${p.stock ? `${p.stock} ც.` : "ამოიწურა"}`),
            running.length > 12 ? `… და კიდევ ${running.length - 12}` : null,
          ]
        : []),
      link ? "" : null,
      link,
    ]),
  };
}

function demand(): Reply {
  const interest = productInterest(30);
  const sales = salesByProduct(30);
  const byId = new Map(adminCatalog().map((p) => [p.id, p]));
  const rows: { p: AdminProduct; views: number; carts: number; sold: number; score: number }[] = [];
  for (const id of new Set([...interest.keys(), ...sales.keys()])) {
    const p = byId.get(id);
    if (!p) continue;
    const { views, carts } = interest.get(id) ?? { views: 0, carts: 0 };
    const sold = sales.get(id)?.units ?? 0;
    rows.push({ p, views, carts, sold, score: demandScore({ views, carts, sold }) });
  }
  rows.sort((a, b) => b.score - a.score);
  const searches = topSearches(30, 6);
  const missed = missedSearches(30, 5);
  if (!rows.length && !searches.length)
    return {
      text: "🔥 <b>მოთხოვნადი</b>\n\nჯერ მონაცემი არ არის — ნახვები, კალათები და ძიებები საიტის გაშვების შემდეგ დაგროვდება.\n<i>შენი საკუთარი დათვალიერება არ ითვლება.</i>",
    };
  return {
    text: join([
      "🔥 <b>მოთხოვნადი · ბოლო 30 დღე</b>",
      "",
      ...rows.slice(0, 8).map((r, i) => `${i + 1}. ${productName(r.p)} — 👁 ${num(r.views)} · 🛒 ${num(r.carts)} · ✅ ${num(r.sold)} · ${shelf(r.p)}`),
      searches.length ? "" : null,
      searches.length ? `🔎 <b>ეძებენ:</b> ${searches.map((s) => `${escapeHtml(s.term)} (${s.count})`).join(", ")}` : null,
      missed.length ? `❌ <b>ვერ იპოვეს:</b> ${missed.map((s) => `${escapeHtml(s.term)} (${s.count})`).join(", ")}` : null,
      "",
      "<i>👁 ნახვა · 🛒 კალათაში · ✅ გაიყიდა</i>",
      adminLink("/admin/insights"),
    ]),
  };
}

/** A product code, barcode or name → price, stock and the last 30 days. */
function lookup(input: string): Reply {
  const q = input.trim().slice(0, 60);
  const exact = findByBarcode(q);
  let hits: AdminProduct[] = exact ? [exact] : [];
  let total = hits.length;
  if (!exact) {
    const products = adminCatalog();
    const index = buildSearchIndex(products);
    const terms = parseQuery(q);
    const test = searchFilter(index, terms);
    if (test) {
      const found = products.filter((p) => test(p.id));
      total = found.length;
      hits = found.sort((a, b) => score(index.get(b.id)!, terms, q) - score(index.get(a.id)!, terms, q)).slice(0, 6);
    }
  }
  if (!hits.length)
    return { text: `🔎 „${escapeHtml(q)}“ — ვერაფერი ვიპოვე.\n\nდაწერე კოდი (<code>70.950</code>), შტრიხკოდი ან სახელი (Black, შავი), ან აირჩიე ღილაკი ქვემოთ.` };
  const sold = unitsSold(startOfDayIso(29));
  const views = productInterest(30);
  return {
    text: join([
      `🔎 <b>${escapeHtml(q)}</b>${total > hits.length ? ` — ${total} შედეგიდან პირველი ${hits.length}` : ""}`,
      "",
      ...hits.flatMap((p) => [
        `• ${productName(p)} — <b>${gel(p.price)}</b>${p.compareAt ? ` <s>${gel(p.compareAt)}</s>` : ""}${p.hidden ? " · 🙈 დამალულია" : ""}`,
        `   ${stockLine(p)} · 30 დღეში გაიყიდა ${num(sold.get(p.id) ?? 0)}${views.get(p.id)?.views ? ` · 👁 ${num(views.get(p.id)!.views)}` : ""}`,
      ]),
    ]),
  };
}

function help(): Reply {
  const n = getNotify();
  const live = site.url.startsWith("https://");
  return {
    text: join([
      "👋 <b>PIJILO ბოტი</b> — მოკლე პასუხები შენი მაღაზიიდან.",
      "",
      `${BUTTON.orders} · /orders — ყველა შეკვეთა კატეგორიებით: ფიგურები, ლითოფანი, String Art, პორტრეტები…`,
      `${BUTTON.today} · /today — შემოსავალი, მოგება, რა გასაგზავნი`,
      `${BUTTON.month} · /month — თვე, წინა თვესთან შედარება, ტოპ პროდუქტები`,
      `${BUTTON.ship} · /ship — გადახდილი შეკვეთები, ღილაკით „✅ გაგზავნილია“`,
      `${BUTTON.restock} · /restock — რა შევუკვეთო Vallejo-ს, რა იწურება`,
      `${BUTTON.demand} · /demand — რას ათვალიერებენ და ეძებენ საიტზე`,
      "",
      "🔎 დაწერე კოდი (<code>70.950</code>), შტრიხკოდი ან სახელი — გეტყვი ფასს და მარაგს.",
      "🧾 დაწერე შეკვეთის № (<code>LT-…</code>, <code>PJ-…</code>) — გაჩვენებ შეკვეთას.",
      "🏷 ყოველ შეკვეთას აქვს ჰეშთეგი (#ლითოფანი, #ბიუსტი…): დააჭირე და Telegram აჩვენებს ამ კატეგორიის ყველა შეკვეთას; #შეკვეთა — ყველას.",
      "🔘 ღილაკები შეკვეთის ქვეშ: 📞 დავუკავშირდი → 🛠 მზადდება → ✅ დასრულდა (ადმინშიც იცვლება).",
      live && n.daily ? `🌙 ყოველ საღამოს ${DAILY_HOUR}:00-ზე — დღის შეჯამება.` : null,
      live && n.monthly ? "🗓 ყოველი თვის 1-ში — წინა თვის შეჯამება." : null,
    ]),
  };
}

const COMMANDS: Record<Command, () => Reply> = { orders, today: () => today(), month, ship, restock, demand, help };

function answer(input: string): Reply {
  const text = input.trim();
  const slash = text.match(/^\/([a-z_]+)(?:@\w+)?/i);
  if (slash) return COMMANDS[SLASH[slash[1].toLowerCase()] ?? "help"]();
  const plain = text.replace(/^[^\p{L}\p{N}]+/u, "").toLowerCase();
  const word = WORDS.find(([re]) => re.test(plain));
  if (word) return COMMANDS[word[1]]();
  const id = text.replace(/^№\s*/, "").toUpperCase();
  if (/^(PJ|ST)-[A-Z0-9]{4,16}-[A-Z0-9]{2,6}$/.test(id)) return orderCard(id) ?? { text: `შეკვეთა <code>${escapeHtml(id)}</code> ვერ ვიპოვე.` };
  // A personalized order: PL-1A2B3C4D5E6F, RQ-MJ4K2P1Q-AB12 …
  if (/^(RQ|PJ|POP|3D|SA|LT|PL|MK|CM)-[0-9A-Z-]{6,24}$/.test(id))
    return requestCard(id) ?? { text: `შეკვეთა <code>${escapeHtml(id)}</code> ვერ ვიპოვე.` };
  return lookup(text);
}

// ───────────────────────────── Telegram side ─────────────────────────────

/** Telegram allows 4096 characters; long lists are cut at a line break (every line closes its own tags). */
function fit(text: string, max = 4000) {
  if (text.length <= max) return text;
  const cut = text.lastIndexOf("\n", max - 2);
  return `${text.slice(0, cut > 0 ? cut : max - 2)}\n…`;
}

async function send(chatId: number | string, r: Reply) {
  await telegram("sendMessage", {
    chat_id: chatId,
    text: fit(r.text),
    parse_mode: "HTML",
    link_preview_options: { is_disabled: true },
    // A reply without its own buttons brings back the menu under the typing field.
    reply_markup: r.keyboard?.length ? { inline_keyboard: r.keyboard } : MENU,
  });
}

/** Replaces a message the bot sent (lists step back and forth in place); sends a new one if that is not possible. */
async function show(chatId: number, message: Message | undefined, r: Reply) {
  if (message)
    try {
      await telegram("editMessageText", {
        chat_id: chatId,
        message_id: message.message_id,
        text: fit(r.text),
        parse_mode: "HTML",
        link_preview_options: { is_disabled: true },
        reply_markup: { inline_keyboard: r.keyboard ?? [] },
      });
      return;
    } catch (error) {
      if (/not modified/i.test((error as Error).message)) return;
    }
  await send(chatId, r);
}

const isOwner = (chat?: Chat) => !!chat && String(chat.id) === ownerChat();

const g = globalThis as unknown as { __pjBotStrangers?: Map<number, number> };

/** Someone else found the bot: one short answer an hour at most (the chat ID helps when adding a new chat). */
async function stranger(m: Message) {
  if (!/^\/start\b/.test(m.text ?? "")) return;
  const seen = (g.__pjBotStrangers ??= new Map());
  if (Date.now() - (seen.get(m.chat.id) ?? 0) < 3600_000) return;
  if (seen.size > 500) seen.clear();
  seen.set(m.chat.id, Date.now());
  await telegram("sendMessage", { chat_id: m.chat.id, text: `🔒 ეს PIJILO-ს პირადი ბოტია.\nამ ჩატის ID: ${m.chat.id}` });
}

async function onMessage(m: Message) {
  if (!isOwner(m.chat)) return stranger(m);
  // Sent while the server was off: an old question is better left than answered late.
  if (Date.now() / 1000 - m.date > 10 * 60) return;
  let reply: Reply;
  try {
    reply = answer(m.text ?? "");
  } catch (error) {
    console.error("[bot] answer:", (error as Error).message);
    reply = { text: "⚠️ ვერ მოვიძიე — სცადე ცოტა ხანში." };
  }
  await send(m.chat.id, reply);
}

/** Buttons under an order: what each one does and from which status. */
const MOVES: Record<string, { from: OrderStatus; to: OrderStatus; done: string }> = {
  s: { from: "paid", to: "shipped", done: "🚚 მოინიშნა: გაგზავნილია" },
  d: { from: "shipped", to: "completed", done: "🏁 მოინიშნა: ჩაბარდა" },
  u: { from: "shipped", to: "paid", done: "↩️ გაუქმდა — ისევ გასაგზავნია" },
};

function move(kind: string, id: string) {
  const step = MOVES[kind];
  const now = orderStatus(id);
  if (!now) return "შეკვეთა ვერ მოიძებნა";
  if (now !== step.from) return `სტატუსი უკვე: ${ORDER_STATUS_LABEL[now] ?? now}`;
  setOrderStatus(id, step.to);
  return step.done;
}

async function onButton(cb: Callback) {
  const chat = cb.message?.chat;
  let toast: string | undefined;
  try {
    if (!chat || !isOwner(chat)) return;
    const data = cb.data ?? "";
    const i = data.indexOf(":");
    const kind = i > 0 ? data.slice(0, i) : data;
    const id = i > 0 ? data.slice(i + 1) : "";
    if (kind === "o") {
      const card = orderCard(id);
      if (card) await send(chat.id, card);
      else toast = "შეკვეთა ვერ მოიძებნა";
    } else if (kind === "c" && Object.hasOwn(COMMANDS, id)) {
      await send(chat.id, COMMANDS[id as Command]());
    } else if (kind === "k") {
      // 🗂 lists: "k:home", "k:<category>", "k:<category>:x" (finished ones); they replace the list in place.
      const [category, closed] = id.split(":");
      if (category === "home") await show(chat.id, cb.message, orders());
      else if (category === "all" || isCategory(category)) await show(chat.id, cb.message, categoryList(category, closed === "x"));
    } else if (kind === "r") {
      // "r:<reference>" sends the order's card; "r:<reference>:e" refreshes the card it was tapped under.
      const [ref, refresh] = id.split(":");
      const card = requestCard(ref);
      if (!card) toast = "შეკვეთა ვერ მოიძებნა";
      else if (refresh === "e") {
        await show(chat.id, cb.message, card);
        toast = "🔄 განახლდა";
      } else await send(chat.id, card);
    } else if (kind === "p") {
      toast = (await requestPhotos(id)) ?? "📷 ფოტოები ქვემოთაა";
    } else if (kind === "q") {
      // A status button under a personalized order: "q:<code>:<reference>".
      const [code, ref] = id.split(":");
      const to = STATUS_CODE[code];
      const before = getRequest(ref);
      if (!before || !to) toast = "შეკვეთა ვერ მოიძებნა";
      else if (before.status === to) toast = `სტატუსი უკვე: ${REQUEST_STATUS_LABEL[to]}`;
      else if (!requestButtons(ref, before.status).flat().some((b) => "callback_data" in b && b.callback_data === data))
        // An old message: the order moved on meanwhile (maybe in the admin panel). Show its buttons as they are now.
        toast = `სტატუსი უკვე შეიცვალა: ${REQUEST_STATUS_LABEL[before.status] ?? before.status}`;
      else {
        updateRequest(ref, { status: to });
        toast = `${REQUEST_ICON[to]} მოინიშნა: ${REQUEST_STATUS_LABEL[to]}`;
      }
      const now = getRequest(ref);
      if (now && cb.message) {
        const isCard = cb.message.reply_markup?.inline_keyboard?.some((row) => row.some((b) => b.callback_data === `r:${ref}:e`));
        if (isCard) await show(chat.id, cb.message, requestCard(ref)!);
        else
          await telegram("editMessageReplyMarkup", {
            chat_id: chat.id,
            message_id: cb.message.message_id,
            reply_markup: { inline_keyboard: noticeKeyboard(now) },
          }).catch(() => {}); // "message is not modified" when nothing changed
      }
    } else if (Object.hasOwn(MOVES, kind)) {
      toast = move(kind, id);
      // The buttons under that message follow the order's status (also when it was changed in the admin panel).
      const status = orderStatus(id);
      if (cb.message)
        await telegram("editMessageReplyMarkup", {
          chat_id: chat.id,
          message_id: cb.message.message_id,
          reply_markup: { inline_keyboard: status ? orderButtons(id, status) : [] },
        }).catch(() => {}); // "message is not modified" when nothing changed
    }
  } finally {
    await telegram("answerCallbackQuery", { callback_query_id: cb.id, ...(toast ? { text: toast } : {}) }).catch(() => {});
  }
}

/** One message or button tap from Telegram. Never throws. */
export async function handleUpdate(update: TgUpdate) {
  try {
    if (update.callback_query) await onButton(update.callback_query);
    else if (update.message?.text) await onMessage(update.message);
  } catch (error) {
    console.error("[bot]", (error as Error).message);
  }
}

// ───────────────────────────── scheduled summaries ─────────────────────────────

/** Claims a summary in the settings table, so it goes out once even if the server restarts. */
const claim = (key: string, value: string) =>
  Number(
    run(
      "INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value WHERE settings.value <> excluded.value",
      key,
      value,
    ).changes,
  ) > 0;

function dailyDigest(): Reply | null {
  const s = summary(startOfDayIso(0));
  const toShip = orderCounts().paid ?? 0;
  const requests = requestCounts().new ?? 0;
  if (!s.orders && !toShip && !requests) return null; // a quiet day with nothing waiting: no message
  return today(`🌙 <b>დღის შეჯამება</b> · ${dayTitle()}`);
}

function monthDigest(): Reply | null {
  const local = new Date(Date.now() + H4);
  const y = local.getUTCFullYear();
  const m = local.getUTCMonth() - 1; // last month (-1 = December of last year)
  const start = monthStart(y, m);
  const end = monthStart(y, m + 1);
  const s = summary(start, end);
  const before = summary(monthStart(y, m - 1), start);
  if (!s.orders && !before.orders) return null; // the shop has not sold anything yet
  const delta = change(s.revenue, before.revenue);
  return {
    text: join([
      `🗓 <b>${MONTHS[(m + 12) % 12]} — თვის შეჯამება</b>`,
      "",
      ...periodLines(s, start, end, "ამ თვეში გაყიდვა არ ყოფილა"),
      delta ? `${delta} · ${MONTHS[(m + 11) % 12]}: ${gel(before.revenue)}` : null,
      ...topLines(start, end, 5),
      testNote(),
    ]),
  };
}

/** The evening / monthly summary (asked for by the timer in bot-runner.ts). Returns whether a message went out. */
export async function runJob(job: "daily" | "monthly"): Promise<boolean> {
  if (!getNotify()[job]) return false;
  const key = job === "daily" ? tbilisiDay() : tbilisiDay().slice(0, 7);
  const name = `bot.${job}`;
  if (!claim(name, key)) return false;
  const reply = job === "daily" ? dailyDigest() : monthDigest();
  if (!reply) return false;
  try {
    await send(ownerChat(), reply);
    return true;
  } catch (error) {
    run("DELETE FROM settings WHERE key = ? AND value = ?", name, key); // Telegram unreachable: try again next minute
    throw error;
  }
}
