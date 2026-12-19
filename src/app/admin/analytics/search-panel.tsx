import { getSearchReport } from "@/lib/analytics/search-report";

const fmt = (n: number) => n.toLocaleString("en-IN");
const change = (now: number, before: number) =>
  !before ? (now ? "new" : "–") : `${now >= before ? "▲" : "▼"} ${Math.abs(Math.round(((now - before) / before) * 100))}%`;

function Table({ title, note, rows, cols }: { title: string; note?: string; rows: Record<string, string | number>[]; cols: [string, string][] }) {
  return (
    <div className="glass rounded-3xl p-6">
      <h3 className="font-display text-base font-semibold">{title}</h3>
      {note && <p className="mt-1 text-xs text-muted-foreground">{note}</p>}
      {rows.length === 0 ? (
        <p className="mt-4 text-sm text-muted-foreground">Nothing yet.</p>
      ) : (
        <table className="mt-4 w-full text-sm">
          <thead className="text-left text-xs text-muted-foreground">
            <tr>
              {cols.map(([, label], i) => (
                <th key={label} className={`pb-2 font-normal ${i ? "text-right" : ""}`}>{label}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i} className="border-t border-border">
                {cols.map(([key], j) => (
                  <td key={key} className={`py-1.5 ${j ? "text-right font-mono text-xs text-muted-foreground" : "max-w-[16rem] truncate pr-3"}`}>
                    {r[key]}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

export async function SearchPanel() {
  let report;
  try {
    report = await getSearchReport();
  } catch (err) {
    return (
      <p className="rounded-2xl border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive">
        Google Search data could not be loaded: {err instanceof Error ? err.message : "unknown error"}
      </p>
    );
  }
  if (!report) return <p className="text-sm text-muted-foreground">Search Console is not connected (GSC_SERVICE_ACCOUNT_B64 is not set).</p>;
  const { totals, previous } = report;
  const stats = [
    { label: "Clicks from Google", value: fmt(totals.clicks), sub: change(totals.clicks, previous.clicks) },
    { label: "Times shown in Google", value: fmt(totals.impressions), sub: change(totals.impressions, previous.impressions) },
    { label: "Click rate", value: `${(totals.ctr * 100).toFixed(1)}%`, sub: "clicks ÷ times shown" },
    { label: "Average position", value: totals.position.toFixed(1), sub: "lower is better (1 = top)" },
  ];
  return (
    <div className="space-y-4 border-t border-border pt-10">
      <div>
        <h2 className="font-display text-xl font-semibold">Google Search</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          From Search Console, {report.range.start} to {report.range.end} (Google&rsquo;s data lags about 2 days). Updated hourly.
        </p>
      </div>
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        {stats.map((s) => (
          <div key={s.label} className="glass rounded-2xl p-4">
            <p className="text-xs text-muted-foreground">{s.label}</p>
            <p className="mt-1 font-display text-3xl font-semibold">{s.value}</p>
            <p className="mt-1 text-xs text-muted-foreground">{s.sub}</p>
          </div>
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Table
          title="What people searched"
          rows={report.queries.map((q) => ({ ...q, position: q.position.toFixed(1) }))}
          cols={[["query", "Query"], ["clicks", "Clicks"], ["impressions", "Shown"], ["position", "Pos."]]}
        />
        <Table
          title="Pages Google sends people to"
          rows={report.pages.map((p) => ({ ...p, position: p.position.toFixed(1) }))}
          cols={[["path", "Page"], ["clicks", "Clicks"], ["impressions", "Shown"], ["position", "Pos."]]}
        />
        <Table
          title="Quick wins"
          note="Shown often on page 1 bottom / page 2 but rarely clicked: improve the title or content."
          rows={report.opportunities.map((q) => ({ ...q, position: q.position.toFixed(1) }))}
          cols={[["query", "Query"], ["impressions", "Shown"], ["position", "Pos."]]}
        />
        <Table
          title="Countries (Google)"
          rows={report.countries}
          cols={[["country", "Country"], ["clicks", "Clicks"], ["impressions", "Shown"]]}
        />
      </div>
    </div>
  );
}
