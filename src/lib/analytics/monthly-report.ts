import { getPosts } from "@/lib/blog";
import { ready } from "./db";
import { isoDay, pathOf, searchAnalytics, searchConsoleConfigured, totals, type GscRow } from "./search-console";

// One calendar month compared with the month before: what ranks, what moved, what to improve.
type Totals = ReturnType<typeof totals>;
export type Conversions = { contacts: number; resume: number; social: number };
export type PageRow = { path: string; clicks: number; impressions: number; position: number; change: number };

export type MonthlyReport = {
  month: string;
  partial: boolean;
  search: { totals: Totals; previous: Totals; top: PageRow[]; gainers: PageRow[]; losers: PageRow[]; improve: PageRow[] } | null;
  traffic: { views: number; visitors: number; previousViews: number; previousVisitors: number } | null;
  conversions: Conversions;
  previousConversions: Conversions;
  newPosts: { slug: string; title: string }[];
};

const day = (d: Date) => d.toISOString().slice(0, 10);
const monthStart = (month: string, offset = 0) => {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + offset, 1));
};

export function reportMonths(): string[] {
  const current = new Date().toISOString().slice(0, 7);
  return Array.from({ length: 6 }, (_, i) => day(monthStart(current, -i)).slice(0, 7));
}

async function searchSection(start: Date, end: Date, pStart: Date, pEnd: Date): Promise<MonthlyReport["search"]> {
  if (!searchConsoleConfigured()) return null;
  const range = (a: Date, b: Date) => ({ startDate: day(a), endDate: day(b) });
  const [dates, prevDates, pages, prevPages] = await Promise.all([
    searchAnalytics({ ...range(start, end), dimensions: ["date"] }),
    searchAnalytics({ ...range(pStart, pEnd), dimensions: ["date"] }),
    searchAnalytics({ ...range(start, end), dimensions: ["page"], rowLimit: 2000 }),
    searchAnalytics({ ...range(pStart, pEnd), dimensions: ["page"], rowLimit: 2000 }),
  ]);
  const clean = (rows: GscRow[]) => rows.filter((r) => !r.keys[0].includes("#"));
  const before = new Map(clean(prevPages).map((r) => [r.keys[0], r.clicks]));
  const rows: PageRow[] = clean(pages).map((r) => ({
    path: pathOf(r.keys[0]),
    clicks: r.clicks,
    impressions: r.impressions,
    position: r.position,
    change: r.clicks - (before.get(r.keys[0]) ?? 0),
  }));
  const now = new Set(clean(pages).map((r) => r.keys[0]));
  const vanished: PageRow[] = clean(prevPages)
    .filter((r) => !now.has(r.keys[0]) && r.clicks > 0)
    .map((r) => ({ path: pathOf(r.keys[0]), clicks: 0, impressions: 0, position: 0, change: -r.clicks }));
  return {
    totals: totals(dates),
    previous: totals(prevDates),
    top: [...rows].sort((a, b) => b.clicks - a.clicks || b.impressions - a.impressions).slice(0, 15),
    gainers: rows.filter((r) => r.change > 0).sort((a, b) => b.change - a.change).slice(0, 10),
    losers: [...rows, ...vanished].filter((r) => r.change < 0).sort((a, b) => a.change - b.change).slice(0, 10),
    improve: rows
      .filter((r) => r.impressions >= 50 && r.position >= 4 && r.position <= 20 && r.clicks / r.impressions < 0.02)
      .sort((a, b) => b.impressions - a.impressions)
      .slice(0, 15),
  };
}

async function visitorStats(from: Date, to: Date) {
  const db = await ready();
  if (!db) return null;
  const { rows } = await db.query(
    `SELECT count(*) FILTER (WHERE event='page_view')::int AS views,
            count(DISTINCT visitor)::int AS visitors,
            count(*) FILTER (WHERE event='contact_submit')::int AS contacts,
            count(*) FILTER (WHERE event='resume_download')::int AS resume,
            count(*) FILTER (WHERE event='social_click')::int AS social
       FROM site_events WHERE occurred_at >= $1 AND occurred_at < $2 AND NOT is_suspect`,
    [from, to],
  );
  return rows[0] as { views: number; visitors: number } & Conversions;
}

export async function getMonthlyReport(month: string): Promise<MonthlyReport> {
  const start = monthStart(month);
  const next = monthStart(month, 1);
  const pStart = monthStart(month, -1);
  // Search Console lags about two days.
  const available = new Date(`${isoDay(2)}T00:00:00Z`);
  const lastDay = new Date(next.getTime() - 86_400_000);
  const partial = available < lastDay;
  const end = partial ? (available < start ? start : available) : lastDay;
  // A month in progress is compared with the same number of days of the month before.
  const pEnd = partial
    ? new Date(Math.min(pStart.getTime() + (end.getTime() - start.getTime()), start.getTime() - 86_400_000))
    : new Date(start.getTime() - 86_400_000);
  const dayAfter = (d: Date) => new Date(d.getTime() + 86_400_000);

  const [search, cur, prev, posts] = await Promise.all([
    searchSection(start, end, pStart, pEnd).catch((err) => {
      console.error("[monthly-report]", err);
      return null;
    }),
    visitorStats(start, dayAfter(end)),
    visitorStats(pStart, dayAfter(pEnd)),
    getPosts(),
  ]);
  const none: Conversions = { contacts: 0, resume: 0, social: 0 };
  const conv = (r: typeof cur): Conversions => (r ? { contacts: r.contacts, resume: r.resume, social: r.social } : none);

  return {
    month,
    partial,
    search,
    traffic: cur && prev ? { views: cur.views, visitors: cur.visitors, previousViews: prev.views, previousVisitors: prev.visitors } : null,
    conversions: conv(cur),
    previousConversions: conv(prev),
    newPosts: posts
      .filter((p) => !p.draft && p.date >= day(start) && p.date < day(next) && p.date <= day(new Date()))
      .map((p) => ({ slug: p.slug, title: p.title })),
  };
}
