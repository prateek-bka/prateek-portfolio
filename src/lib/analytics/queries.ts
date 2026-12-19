import { flushEvents, ready } from "./db";

export const RANGES = [
  { key: "24h", label: "24 hours", hours: 24, unit: "hour", step: "1 hour" },
  { key: "7d", label: "7 days", hours: 24 * 7, unit: "day", step: "1 day" },
  { key: "30d", label: "30 days", hours: 24 * 30, unit: "day", step: "1 day" },
  { key: "90d", label: "90 days", hours: 24 * 90, unit: "day", step: "1 day" },
] as const;
export type RangeKey = (typeof RANGES)[number]["key"];

export type Kpi = { current: number; previous: number };
export type Named = { name: string; value: number };

export type Analytics = {
  configured: boolean;
  kpis: Record<"visitors" | "views" | "sessions" | "contacts" | "resume" | "social", Kpi>;
  timeline: { bucket: string; views: number; visitors: number }[];
  sources: Named[];
  pages: Named[];
  blogs: Named[];
  projects: Named[];
  countries: Named[];
  regions: Named[];
  cities: Named[];
  suspectViews: number;
  includeSuspect: boolean;
  devices: Named[];
  browsers: Named[];
  socials: Named[];
  scroll: Named[];
  recent: { at: string; event: string; label: string | null; path: string | null; device: string | null; source: string | null }[];
};

const TZ = "Asia/Kolkata";
const named = (rows: { name: string | null; value: string }[]): Named[] =>
  rows.map((r) => ({ name: r.name ?? "unknown", value: Number(r.value) }));

export async function getAnalytics(key: RangeKey, includeSuspect = false): Promise<Analytics> {
  const empty = (): Kpi => ({ current: 0, previous: 0 });
  const base: Analytics = {
    configured: false,
    kpis: { visitors: empty(), views: empty(), sessions: empty(), contacts: empty(), resume: empty(), social: empty() },
    timeline: [], sources: [], pages: [], blogs: [], projects: [], countries: [], regions: [], cities: [], suspectViews: 0, includeSuspect, devices: [], browsers: [], socials: [], scroll: [], recent: [],
  };
  await flushEvents();
  const db = await ready();
  if (!db) return base;

  const r = RANGES.find((x) => x.key === key) ?? RANGES[2];
  const q = async (sql: string, params: unknown[] = [r.hours, includeSuspect]) => (await db.query(sql, params)).rows;
  const from = `now() - ($1 * interval '1 hour')`;
  const win = `occurred_at >= ${from} AND ($2::boolean OR NOT is_suspect)`;
  const fmt = r.unit === "hour" ? "YYYY-MM-DD HH24:00" : "YYYY-MM-DD";

  const [kpi, timeline, sources, pages, blogs, projects, devices, browsers, socials, scroll, recent, countries, regions, cities, suspect] = await Promise.all([
    q(`SELECT (occurred_at >= ${from}) AS cur,
         count(DISTINCT visitor) AS visitors,
         count(*) FILTER (WHERE event='page_view') AS views,
         count(*) FILTER (WHERE event='page_view' AND is_entry) AS sessions,
         count(*) FILTER (WHERE event='contact_submit') AS contacts,
         count(*) FILTER (WHERE event='resume_download') AS resume,
         count(*) FILTER (WHERE event='social_click') AS social
       FROM site_events WHERE occurred_at >= now() - (2 * $1 * interval '1 hour') AND ($2::boolean OR NOT is_suspect) GROUP BY 1`),
    q(`SELECT to_char(b.t, '${fmt}') AS bucket,
         count(e.*) FILTER (WHERE e.event='page_view') AS views,
         count(DISTINCT e.visitor) AS visitors
       FROM generate_series(
              date_trunc('${r.unit}', (${from}) AT TIME ZONE '${TZ}'),
              date_trunc('${r.unit}', now() AT TIME ZONE '${TZ}'),
              interval '${r.step}') AS b(t)
       LEFT JOIN site_events e ON e.occurred_at >= ${from} AND ($2::boolean OR NOT e.is_suspect)
         AND date_trunc('${r.unit}', e.occurred_at AT TIME ZONE '${TZ}') = b.t
       GROUP BY b.t ORDER BY b.t`),
    q(`SELECT source || CASE WHEN medium IN ('none','referral') THEN '' ELSE ' (' || medium || ')' END AS name, count(*) AS value
       FROM site_events WHERE ${win} AND is_entry AND event='page_view' GROUP BY 1 ORDER BY 2 DESC LIMIT 8`),
    q(`SELECT path AS name, count(*) AS value FROM site_events WHERE ${win} AND event='page_view' GROUP BY 1 ORDER BY 2 DESC LIMIT 8`),
    q(`SELECT path AS name, count(*) AS value FROM site_events WHERE ${win} AND event='page_view' AND path LIKE '/blog/%' GROUP BY 1 ORDER BY 2 DESC LIMIT 8`),
    q(`SELECT path AS name, count(*) AS value FROM site_events WHERE ${win} AND event='page_view' AND path LIKE '/projects/%' GROUP BY 1 ORDER BY 2 DESC LIMIT 8`),
    q(`SELECT device AS name, count(DISTINCT visitor) AS value FROM site_events WHERE ${win} GROUP BY 1 ORDER BY 2 DESC`),
    q(`SELECT browser || ' · ' || os AS name, count(DISTINCT visitor) AS value FROM site_events WHERE ${win} GROUP BY 1 ORDER BY 2 DESC LIMIT 6`),
    q(`SELECT label AS name, count(*) AS value FROM site_events WHERE ${win} AND event='social_click' GROUP BY 1 ORDER BY 2 DESC LIMIT 8`),
    q(`SELECT label || '%' AS name, count(DISTINCT visitor) AS value FROM site_events WHERE ${win} AND event='scroll_depth' GROUP BY label ORDER BY label::int`),
    q(`SELECT to_char(occurred_at AT TIME ZONE '${TZ}', 'DD Mon HH24:MI') AS at, event, label, path, device, source
       FROM site_events WHERE ${win} AND event NOT IN ('page_view','scroll_depth') ORDER BY occurred_at DESC LIMIT 25`),
    q(`SELECT country AS name, count(DISTINCT visitor) AS value FROM site_events WHERE ${win} AND country IS NOT NULL GROUP BY 1 ORDER BY 2 DESC LIMIT 10`),
    q(`SELECT region || ', ' || country AS name, count(DISTINCT visitor) AS value FROM site_events WHERE ${win} AND region IS NOT NULL GROUP BY 1 ORDER BY 2 DESC LIMIT 10`),
    q(`SELECT city || ', ' || coalesce(region, country) AS name, count(DISTINCT visitor) AS value FROM site_events WHERE ${win} AND city IS NOT NULL GROUP BY 1 ORDER BY 2 DESC LIMIT 10`),
    q(`SELECT count(*) AS n FROM site_events WHERE occurred_at >= ${from} AND is_suspect AND event='page_view'`, [r.hours]),
  ]);

  const kpis = base.kpis;
  for (const row of kpi) {
    const side = row.cur ? "current" : "previous";
    for (const k of Object.keys(kpis) as (keyof typeof kpis)[]) kpis[k][side] = Number(row[k]);
  }
  return {
    configured: true,
    kpis,
    timeline: timeline.map((t) => ({ bucket: t.bucket, views: Number(t.views), visitors: Number(t.visitors) })),
    sources: named(sources), pages: named(pages), blogs: named(blogs), projects: named(projects),
    countries: named(countries), regions: named(regions), cities: named(cities),
    suspectViews: Number(suspect[0]?.n ?? 0), includeSuspect,
    devices: named(devices), browsers: named(browsers), socials: named(socials), scroll: named(scroll),
    recent,
  };
}
