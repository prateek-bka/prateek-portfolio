import { createSign } from "node:crypto";

// Google Search Console API via a service account added as a Restricted user on the property.
// Env: GSC_SERVICE_ACCOUNT_B64 (base64 of the JSON key), GSC_SITE (default sc-domain:prateekagrawal.com).
export const GSC_SITE = process.env.GSC_SITE ?? "sc-domain:prateekagrawal.com";
const SITE_URL = "https://prateekagrawal.com";

type ServiceAccount = { client_email: string; private_key: string };

function loadKey(): ServiceAccount | null {
  const b64 = process.env.GSC_SERVICE_ACCOUNT_B64;
  return b64 ? JSON.parse(Buffer.from(b64, "base64").toString("utf8")) : null;
}

export const searchConsoleConfigured = () => !!process.env.GSC_SERVICE_ACCOUNT_B64;
export const isoDay = (daysAgo: number) => new Date(Date.now() - daysAgo * 86_400_000).toISOString().slice(0, 10);
export const pathOf = (url: string) => url.replace(SITE_URL, "") || "/";

const cache = globalThis as unknown as { __gscToken?: { value: string; expires: number } };

async function accessToken(): Promise<string> {
  if (cache.__gscToken && cache.__gscToken.expires > Date.now() + 60_000) return cache.__gscToken.value;
  const key = loadKey();
  if (!key) throw new Error("GSC_SERVICE_ACCOUNT_B64 is not set.");
  const now = Math.floor(Date.now() / 1000);
  const b64url = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const unsigned = `${b64url({ alg: "RS256", typ: "JWT" })}.${b64url({
    iss: key.client_email,
    scope: "https://www.googleapis.com/auth/webmasters.readonly",
    aud: "https://oauth2.googleapis.com/token",
    iat: now,
    exp: now + 3600,
  })}`;
  const signature = createSign("RSA-SHA256").update(unsigned).sign(key.private_key).toString("base64url");
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: `grant_type=urn:ietf:params:oauth:grant-type:jwt-bearer&assertion=${unsigned}.${signature}`,
  });
  const data = await res.json();
  if (!data.access_token) throw new Error(`Search Console auth failed: ${data.error_description ?? data.error}`);
  cache.__gscToken = { value: data.access_token, expires: Date.now() + data.expires_in * 1000 };
  return data.access_token;
}

export type GscRow = { keys: string[]; clicks: number; impressions: number; ctr: number; position: number };

export async function searchAnalytics(opts: {
  startDate: string;
  endDate: string;
  dimensions: ("query" | "page" | "date" | "country" | "device")[];
  rowLimit?: number;
}): Promise<GscRow[]> {
  const res = await fetch(
    `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(GSC_SITE)}/searchAnalytics/query`,
    {
      method: "POST",
      headers: { authorization: `Bearer ${await accessToken()}`, "content-type": "application/json" },
      body: JSON.stringify({ ...opts, rowLimit: opts.rowLimit ?? 1000, dataState: "all" }),
    },
  );
  const data = await res.json();
  if (data.error) throw new Error(`Search Console query failed: ${data.error.message}`);
  return data.rows ?? [];
}

export function totals(rows: GscRow[]) {
  const clicks = rows.reduce((s, r) => s + r.clicks, 0);
  const impressions = rows.reduce((s, r) => s + r.impressions, 0);
  const weighted = rows.reduce((s, r) => s + r.position * r.impressions, 0);
  return { clicks, impressions, ctr: impressions ? clicks / impressions : 0, position: impressions ? weighted / impressions : 0 };
}
