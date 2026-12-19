import { ready } from "./db";

// Raw events are kept ~6 months: the longest dashboard range (90 days) plus the equal previous
// period it is compared with. Before older events are deleted, their daily totals are saved to
// site_stats_daily, so only the small summaries are kept long-term.
const RETENTION_DAYS = 190;
const EVERY_MS = 24 * 60 * 60 * 1000;
export const CONVERSIONS = ["contact_submit", "resume_download", "email_click"];

const g = globalThis as unknown as { __maintenanceAt?: number };

const dim = (dimension: string, expr: string, grouped = true) => `SELECT day, '${dimension}' AS dimension, ${expr} AS value,
  count(*) FILTER (WHERE event='page_view')::int AS views,
  count(DISTINCT visitor) FILTER (WHERE event='page_view')::int AS visitors,
  count(*) FILTER (WHERE event IN ('${CONVERSIONS.join("','")}'))::int AS conversions
  FROM base GROUP BY day${grouped ? `, ${expr}` : ""}`;

export async function runMaintenanceIfDue(): Promise<void> {
  const now = Date.now();
  if (g.__maintenanceAt && now - g.__maintenanceAt < EVERY_MS) return;
  g.__maintenanceAt = now;
  const db = await ready().catch(() => null);
  if (!db) return;
  const client = await db.connect().catch(() => null);
  if (!client) return;
  try {
    await client.query("BEGIN");
    await client.query(
      `WITH base AS (
         SELECT (occurred_at AT TIME ZONE 'Asia/Kolkata')::date AS day, * FROM site_events
         WHERE occurred_at < now() - ($1 * interval '1 day') AND NOT is_suspect
       ), agg AS (
         ${dim("total", "''", false)}
         UNION ALL ${dim("path", "coalesce(path,'')")}
         UNION ALL ${dim("country", "coalesce(country,'')")}
         UNION ALL ${dim("region", "coalesce(region,'')")}
         UNION ALL ${dim("source", "coalesce(source,'')")}
         UNION ALL ${dim("device", "coalesce(device,'')")}
       )
       INSERT INTO site_stats_daily (day, dimension, value, views, visitors, conversions)
       SELECT day, dimension, value, views, visitors, conversions FROM agg
       ON CONFLICT (day, dimension, value)
       DO UPDATE SET views = EXCLUDED.views, visitors = EXCLUDED.visitors, conversions = EXCLUDED.conversions`,
      [RETENTION_DAYS],
    );
    await client.query("DELETE FROM site_events WHERE occurred_at < now() - ($1 * interval '1 day')", [RETENTION_DAYS]);
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    console.error("[analytics] maintenance failed", err);
  } finally {
    client.release();
  }
}
