import { isoDay, pathOf, searchAnalytics, searchConsoleConfigured, totals } from "./search-console";

// Last-28-days Google Search summary for the dashboard, cached for an hour
// (Search Console data itself lags ~2 days).
export type SearchReport = {
  range: { start: string; end: string };
  totals: { clicks: number; impressions: number; ctr: number; position: number };
  previous: { clicks: number; impressions: number };
  queries: { query: string; clicks: number; impressions: number; position: number }[];
  pages: { path: string; clicks: number; impressions: number; position: number }[];
  countries: { country: string; clicks: number; impressions: number }[];
  opportunities: { query: string; impressions: number; position: number }[];
};

const cache = globalThis as unknown as { __searchReport?: { at: number; report: SearchReport } };

export async function getSearchReport(): Promise<SearchReport | null> {
  if (!searchConsoleConfigured()) return null;
  if (cache.__searchReport && Date.now() - cache.__searchReport.at < 3_600_000) return cache.__searchReport.report;

  const start = isoDay(30);
  const end = isoDay(2);
  const [byDate, prevByDate, queries, pages, countries] = await Promise.all([
    searchAnalytics({ startDate: start, endDate: end, dimensions: ["date"] }),
    searchAnalytics({ startDate: isoDay(58), endDate: isoDay(31), dimensions: ["date"] }),
    searchAnalytics({ startDate: start, endDate: end, dimensions: ["query"], rowLimit: 1000 }),
    searchAnalytics({ startDate: start, endDate: end, dimensions: ["page"], rowLimit: 200 }),
    searchAnalytics({ startDate: start, endDate: end, dimensions: ["country"], rowLimit: 10 }),
  ]);
  const q = queries.map((r) => ({ query: r.keys[0], clicks: r.clicks, impressions: r.impressions, position: r.position }));
  const prev = totals(prevByDate);

  const report: SearchReport = {
    range: { start, end },
    totals: totals(byDate),
    previous: { clicks: prev.clicks, impressions: prev.impressions },
    queries: [...q].sort((a, b) => b.clicks - a.clicks || b.impressions - a.impressions).slice(0, 20),
    pages: pages
      .map((r) => ({ path: pathOf(r.keys[0]), clicks: r.clicks, impressions: r.impressions, position: r.position }))
      .filter((p) => !p.path.includes("#"))
      .sort((a, b) => b.clicks - a.clicks || b.impressions - a.impressions)
      .slice(0, 15),
    countries: countries.map((r) => ({ country: r.keys[0].toUpperCase(), clicks: r.clicks, impressions: r.impressions })),
    // Shown a lot but not clicked: page 1 bottom / page 2, the quickest wins.
    opportunities: q
      .filter((r) => r.impressions >= 10 && r.position > 5 && r.position <= 20)
      .sort((a, b) => b.impressions - a.impressions)
      .slice(0, 15)
      .map(({ query, impressions, position }) => ({ query, impressions, position })),
  };
  cache.__searchReport = { at: Date.now(), report };
  return report;
}
