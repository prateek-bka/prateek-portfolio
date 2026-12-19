import { createHash } from "node:crypto";
import { Pool } from "pg";
import { EMPTY_GEO, isDatacentre, lookupGeoBatch } from "./geo";
import { runMaintenanceIfDue } from "./maintenance";

export type SiteEvent = {
  event: string;
  path: string | null;
  label: string | null;
  visitor: string;
  isEntry: boolean;
  source: string | null;
  medium: string | null;
  campaign: string | null;
  referrerHost: string | null;
  device: string;
  browser: string;
  os: string;
};

export type QueuedEvent = SiteEvent & { ip: string };

const g = globalThis as unknown as {
  __pool?: Pool;
  __schema?: Promise<void>;
  __queue?: QueuedEvent[];
  __timer?: ReturnType<typeof setInterval>;
};

export function pool(): Pool | null {
  if (!process.env.DATABASE_URL) return null;
  return (g.__pool ??= new Pool({ connectionString: process.env.DATABASE_URL, max: 3 }));
}

export async function ready(): Promise<Pool | null> {
  const db = pool();
  if (!db) return null;
  g.__schema ??= db
    .query(
      `CREATE TABLE IF NOT EXISTS site_events (
        id bigserial PRIMARY KEY,
        occurred_at timestamptz NOT NULL DEFAULT now(),
        event text NOT NULL,
        path text, label text, visitor text NOT NULL,
        is_entry boolean NOT NULL DEFAULT false,
        source text, medium text, campaign text, referrer_host text,
        device text, browser text, os text
      );
      ALTER TABLE site_events ADD COLUMN IF NOT EXISTS country text, ADD COLUMN IF NOT EXISTS region text,
        ADD COLUMN IF NOT EXISTS city text, ADD COLUMN IF NOT EXISTS is_suspect boolean NOT NULL DEFAULT false;
      CREATE INDEX IF NOT EXISTS site_events_at_idx ON site_events (occurred_at);
      CREATE TABLE IF NOT EXISTS site_stats_daily (
        day date NOT NULL, dimension text NOT NULL, value text NOT NULL,
        views int NOT NULL DEFAULT 0, visitors int NOT NULL DEFAULT 0, conversions int NOT NULL DEFAULT 0,
        PRIMARY KEY (day, dimension, value)
      );`,
    )
    .then(() => undefined);
  try {
    await g.__schema;
  } catch (err) {
    g.__schema = undefined;
    throw err;
  }
  return db;
}

export function parseUserAgent(ua: string) {
  const device = /iPad|Tablet/i.test(ua) ? "tablet" : /Mobi|Android|iPhone/i.test(ua) ? "mobile" : "desktop";
  const browser = /Edg\//.test(ua)
    ? "Edge"
    : /OPR\/|Opera/.test(ua)
      ? "Opera"
      : /Chrome\//.test(ua)
        ? "Chrome"
        : /Firefox\//.test(ua)
          ? "Firefox"
          : /Safari\//.test(ua)
            ? "Safari"
            : "Other";
  const os = /Windows/.test(ua)
    ? "Windows"
    : /Android/.test(ua)
      ? "Android"
      : /iPhone|iPad|iOS/.test(ua)
        ? "iOS"
        : /Mac OS X/.test(ua)
          ? "macOS"
          : /Linux/.test(ua)
            ? "Linux"
            : "Other";
  return { device, browser, os };
}

// Salted per day, so a visitor can't be followed across days and no IP is stored.
export function visitorHash(ip: string, userAgent: string): string {
  const salt = process.env.SESSION_SECRET ?? "portfolio";
  const day = new Date().toISOString().slice(0, 10);
  return createHash("sha256").update(`${salt}|${day}|${ip}|${userAgent}`).digest("hex").slice(0, 32);
}

const queue = () => (g.__queue ??= []);

export async function flushEvents(): Promise<void> {
  const q = queue();
  void runMaintenanceIfDue();
  if (q.length === 0) return;
  const batch = q.splice(0, q.length);
  try {
    const db = await ready();
    if (!db) return;
    const geos = lookupGeoBatch([...new Set(batch.map((e) => e.ip))]);
    const rows = batch.map((e) => {
      const geo = geos.get(e.ip) ?? EMPTY_GEO;
      return { ...e, ...geo, suspect: isDatacentre(geo) };
    });
    const col = (k: string) => rows.map((e) => (e as unknown as Record<string, unknown>)[k]);
    await db.query(
      `INSERT INTO site_events (event, path, label, visitor, is_entry, source, medium, campaign, referrer_host, device, browser, os, country, region, city, is_suspect)
       SELECT * FROM unnest($1::text[], $2::text[], $3::text[], $4::text[], $5::boolean[], $6::text[], $7::text[], $8::text[], $9::text[], $10::text[], $11::text[], $12::text[], $13::text[], $14::text[], $15::text[], $16::boolean[])`,
      [
        col("event"), col("path"), col("label"), col("visitor"), col("isEntry"), col("source"), col("medium"),
        col("campaign"), col("referrerHost"), col("device"), col("browser"), col("os"), col("country"),
        col("region"), col("city"), col("suspect"),
      ],
    );
  } catch (err) {
    console.error("[analytics] flush failed", err);
    q.unshift(...batch.slice(0, 500));
  }
}

export function enqueueEvent(event: QueuedEvent): void {
  if (!process.env.DATABASE_URL) return;
  const q = queue();
  q.push(event);
  if (!g.__timer) {
    g.__timer = setInterval(() => void flushEvents(), 5 * 60_000);
    g.__timer.unref?.();
  }
  if (q.length >= 200) void flushEvents();
}
