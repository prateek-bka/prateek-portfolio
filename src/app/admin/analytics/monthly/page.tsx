import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { requireAdmin } from "@/lib/admin-auth";
import { getMonthlyReport, reportMonths, type PageRow } from "@/lib/analytics/monthly-report";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "Monthly report", robots: { index: false, follow: false } };

const fmt = (n: number) => n.toLocaleString("en-IN");
const delta = (now: number, before: number) =>
  !before ? (now ? "new" : "–") : `${now >= before ? "▲" : "▼"} ${Math.abs(Math.round(((now - before) / before) * 100))}%`;
const monthLabel = (m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" });

function Stat({ label, value, before }: { label: string; value: number | string; before?: number }) {
  return (
    <div className="glass rounded-2xl p-4">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 font-display text-3xl font-semibold">{typeof value === "number" ? fmt(value) : value}</p>
      {before !== undefined && typeof value === "number" && <p className="mt-1 text-xs text-muted-foreground">{delta(value, before)} vs last month</p>}
    </div>
  );
}

function Pages({ title, note, rows, showChange }: { title: string; note?: string; rows: PageRow[]; showChange?: boolean }) {
  return (
    <section className="glass rounded-3xl p-6">
      <h2 className="font-display text-base font-semibold">{title}</h2>
      {note && <p className="mt-1 text-xs text-muted-foreground">{note}</p>}
      {rows.length === 0 ? (
        <p className="mt-4 text-sm text-muted-foreground">Nothing yet.</p>
      ) : (
        <table className="mt-4 w-full text-sm">
          <tbody>
            {rows.map((r) => (
              <tr key={r.path} className="border-t border-border first:border-0">
                <td className="max-w-[18rem] truncate py-1.5 pr-3">{r.path}</td>
                <td className="py-1.5 text-right font-mono text-xs text-muted-foreground">
                  {showChange ? `${r.change > 0 ? "+" : ""}${r.change} clicks` : `${r.clicks} clicks · ${fmt(r.impressions)} shown`}
                  {r.position ? ` · pos ${r.position.toFixed(1)}` : ""}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

async function Report({ searchParams }: { searchParams: PageProps<"/admin/analytics/monthly">["searchParams"] }) {
  await requireAdmin();
  const months = reportMonths();
  const param = (await searchParams).month;
  const month = months.find((m) => m === param) ?? months[0];
  const r = await getMonthlyReport(month);

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-6 py-12">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link href="/admin/analytics" className="text-sm text-primary hover:underline">← Analytics</Link>
          <h1 className="font-display text-3xl font-semibold">{monthLabel(month)}</h1>
          {r.partial && <p className="text-sm text-muted-foreground">Month in progress: compared with the same days last month.</p>}
        </div>
        <div className="flex flex-wrap gap-2">
          {months.map((m) => (
            <Button key={m} asChild size="sm" variant={m === month ? "brand" : "outline"}>
              <Link href={`/admin/analytics/monthly?month=${m}`}>{m}</Link>
            </Button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        {r.traffic && <Stat label="Page views" value={r.traffic.views} before={r.traffic.previousViews} />}
        {r.traffic && <Stat label="Visitors (daily unique)" value={r.traffic.visitors} before={r.traffic.previousVisitors} />}
        <Stat label="Contact messages" value={r.conversions.contacts} before={r.previousConversions.contacts} />
        <Stat label="Resume downloads" value={r.conversions.resume} before={r.previousConversions.resume} />
        <Stat label="Social clicks" value={r.conversions.social} before={r.previousConversions.social} />
        <Stat label="New blog posts" value={r.newPosts.length} />
      </div>

      {r.search && (
        <>
          <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
            <Stat label="Clicks from Google" value={r.search.totals.clicks} before={r.search.previous.clicks} />
            <Stat label="Times shown in Google" value={r.search.totals.impressions} before={r.search.previous.impressions} />
            <Stat label="Click rate" value={`${(r.search.totals.ctr * 100).toFixed(1)}%`} />
            <Stat label="Average position" value={r.search.totals.position.toFixed(1)} />
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <Pages title="Top pages in Google" rows={r.search.top} />
            <Pages title="Biggest gainers" rows={r.search.gainers} showChange />
            <Pages title="Biggest losers" rows={r.search.losers} showChange />
            <Pages title="Worth improving" note="Seen often near page one but rarely clicked: sharpen the title or deepen the page." rows={r.search.improve} />
          </div>
        </>
      )}
      {!r.search && <p className="text-sm text-muted-foreground">Search Console isn&rsquo;t connected or returned an error.</p>}

      <section className="glass rounded-3xl p-6">
        <h2 className="font-display text-base font-semibold">New this month</h2>
        {r.newPosts.length === 0 ? (
          <p className="mt-4 text-sm text-muted-foreground">No new blog posts.</p>
        ) : (
          <ul className="mt-4 space-y-1.5 text-sm">
            {r.newPosts.map((p) => (
              <li key={p.slug}>
                <Link href={`/blog/${p.slug}`} className="text-primary hover:underline">{p.title}</Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

export default function Page(props: PageProps<"/admin/analytics/monthly">) {
  return (
    <Suspense>
      <Report searchParams={props.searchParams} />
    </Suspense>
  );
}
