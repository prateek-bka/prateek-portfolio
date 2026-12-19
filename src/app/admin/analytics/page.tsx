import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { ArrowDownRight, ArrowUpRight, LogOut } from "lucide-react";
import { requireAdmin } from "@/lib/admin-auth";
import { RANGES, getAnalytics, type Kpi, type Named, type RangeKey } from "@/lib/analytics/queries";
import { Button } from "@/components/ui/button";
import { SearchPanel } from "./search-panel";

export const metadata: Metadata = { title: "Analytics", robots: { index: false, follow: false } };

const KPI_LABELS = {
  visitors: "Visitors",
  views: "Page views",
  sessions: "Sessions",
  contacts: "Contact messages",
  resume: "Resume downloads",
  social: "Social clicks",
} as const;

const EVENT_LABELS: Record<string, string> = {
  contact_submit: "Contact message",
  resume_download: "Resume download",
  social_click: "Social click",
  email_click: "Email click",
  command_menu: "⌘K opened",
};

function Delta({ kpi }: { kpi: Kpi }) {
  if (!kpi.previous) return <span className="text-xs text-muted-foreground">{kpi.current ? "new" : "—"}</span>;
  const pct = Math.round(((kpi.current - kpi.previous) / kpi.previous) * 100);
  const up = pct >= 0;
  const Icon = up ? ArrowUpRight : ArrowDownRight;
  return (
    <span className={`flex items-center text-xs ${up ? "text-brand-3" : "text-destructive"}`}>
      <Icon className="size-3.5" />
      {Math.abs(pct)}%
    </span>
  );
}

function Panel({ title, rows, className = "" }: { title: string; rows: Named[]; className?: string }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <section className={`glass rounded-3xl p-6 ${className}`}>
      <h2 className="font-display text-base font-semibold">{title}</h2>
      {rows.length === 0 ? (
        <p className="mt-4 text-sm text-muted-foreground">No data yet.</p>
      ) : (
        <ul className="mt-4 space-y-2.5">
          {rows.map((r) => (
            <li key={r.name} className="relative overflow-hidden rounded-lg text-sm">
              <div className="bg-brand-gradient absolute inset-y-0 left-0 opacity-20" style={{ width: `${(r.value / max) * 100}%` }} />
              <div className="relative flex justify-between gap-3 px-3 py-1.5">
                <span className="truncate">{r.name}</span>
                <span className="font-mono text-muted-foreground">{r.value}</span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

async function Dashboard({ searchParams }: { searchParams: PageProps<"/admin/analytics">["searchParams"] }) {
  await requireAdmin();
  const params = await searchParams;
  const param = params.range;
  const suspect = params.suspect === "1";
  const key = (RANGES.find((r) => r.key === param)?.key ?? "30d") as RangeKey;
  const data = await getAnalytics(key, suspect);
  const peak = Math.max(1, ...data.timeline.map((t) => t.views));

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-6 py-12">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-3xl font-semibold">Analytics</h1>
        <div className="flex items-center gap-2">
          {RANGES.map((r) => (
            <Button key={r.key} asChild size="sm" variant={r.key === key ? "brand" : "outline"}>
              <Link href={`/admin/analytics?range=${r.key}${suspect ? "&suspect=1" : ""}`}>{r.label}</Link>
            </Button>
          ))}
          <form method="post" action="/api/admin/logout">
            <Button size="sm" variant="ghost" type="submit" aria-label="Sign out">
              <LogOut />
            </Button>
          </form>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
        <Link href="/admin/analytics/monthly" className="text-primary hover:underline">
          Monthly report →
        </Link>
        <Link href={`/admin/analytics?range=${key}${suspect ? "" : "&suspect=1"}`} className="hover:text-foreground">
          {suspect ? "✓ Including" : "Excluding"} suspected bot traffic
          {data.suspectViews > 0 && ` (${data.suspectViews} page views)`}
        </Link>
      </div>

      {!data.configured && (
        <p className="glass rounded-2xl p-4 text-sm text-muted-foreground">DATABASE_URL is not set — nothing is being recorded.</p>
      )}

      <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-6">
        {(Object.keys(KPI_LABELS) as (keyof typeof KPI_LABELS)[]).map((k) => (
          <div key={k} className="glass rounded-2xl p-4">
            <p className="text-xs text-muted-foreground">{KPI_LABELS[k]}</p>
            <p className="mt-1 flex items-baseline gap-2">
              <span className="font-display text-3xl font-semibold">{data.kpis[k].current}</span>
              <Delta kpi={data.kpis[k]} />
            </p>
          </div>
        ))}
      </div>

      <section className="glass rounded-3xl p-6">
        <h2 className="font-display text-base font-semibold">Page views</h2>
        <div className="mt-6 flex h-40 items-end gap-px" role="img" aria-label="Page views over time">
          {data.timeline.map((t) => (
            <div
              key={t.bucket}
              title={`${t.bucket} — ${t.views} views, ${t.visitors} visitors`}
              className="bg-brand-gradient min-h-px flex-1 rounded-t opacity-80 hover:opacity-100"
              style={{ height: `${(t.views / peak) * 100}%` }}
            />
          ))}
        </div>
        <div className="mt-2 flex justify-between font-mono text-xs text-muted-foreground">
          <span>{data.timeline[0]?.bucket}</span>
          <span>{data.timeline.at(-1)?.bucket}</span>
        </div>
      </section>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        <Panel title="Where visitors come from" rows={data.sources} />
        <Panel title="Countries" rows={data.countries} />
        <Panel title="States / regions" rows={data.regions} />
        <Panel title="Cities" rows={data.cities} />
        <Panel title="Top pages" rows={data.pages} />
        <Panel title="Devices" rows={data.devices} />
        <Panel title="Projects" rows={data.projects} />
        <Panel title="Blog posts" rows={data.blogs} />
        <Panel title="Browsers" rows={data.browsers} />
        <Panel title="Outbound clicks" rows={data.socials} />
        <Panel title="Scroll depth (visitors)" rows={data.scroll} />
      </div>

      <section className="glass overflow-x-auto rounded-3xl p-6">
        <h2 className="font-display text-base font-semibold">Recent conversions</h2>
        {data.recent.length === 0 ? (
          <p className="mt-4 text-sm text-muted-foreground">No data yet.</p>
        ) : (
          <table className="mt-4 w-full text-left text-sm">
            <thead className="text-xs text-muted-foreground">
              <tr>
                <th className="pb-2 font-normal">When (IST)</th>
                <th className="pb-2 font-normal">Event</th>
                <th className="pb-2 font-normal">Detail</th>
                <th className="pb-2 font-normal">Page</th>
                <th className="pb-2 font-normal">Device</th>
              </tr>
            </thead>
            <tbody>
              {data.recent.map((e, i) => (
                <tr key={i} className="border-t border-border">
                  <td className="py-2 font-mono text-xs">{e.at}</td>
                  <td className="py-2">{EVENT_LABELS[e.event] ?? e.event}</td>
                  <td className="py-2 text-muted-foreground">{e.label ?? ""}</td>
                  <td className="py-2 text-muted-foreground">{e.path}</td>
                  <td className="py-2 text-muted-foreground">{e.device}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading Google Search…</p>}>
        <SearchPanel />
      </Suspense>

      <p className="text-xs text-muted-foreground">
        Locations use IP geolocation by DB-IP.com (CC BY 4.0); IPs are never stored. Visitors are daily-unique (hashed, no cookies, no IPs stored); deltas compare with the previous period. Visit any
        page with <code>?notrack=1</code> once to exclude your own browser.
      </p>
    </div>
  );
}

export default function Page(props: PageProps<"/admin/analytics">) {
  return (
    <Suspense>
      <Dashboard searchParams={props.searchParams} />
    </Suspense>
  );
}
