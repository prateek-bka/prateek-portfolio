import fs from "node:fs";
import path from "node:path";
import { Reader, type CityResponse } from "maxmind";

// Free city-level IP database (DB-IP Lite, .mmdb) mounted at /app/geoip by the server's compose file.
// Without the file everything still works: geography is simply left empty. Lookups happen when queued
// events are saved, so the visitor's IP lives only in memory until then and is never stored.
const DB_PATH =
  process.env.GEOIP_DB_PATH ?? path.join(/*turbopackIgnore: true*/ process.cwd(), "geoip", "GeoLite2-City.mmdb");

// Cloud-provider cities that show up as "US visitors": JS-running crawlers and monitors, not people.
const DATACENTRE_CITIES = new Set([
  "Ashburn", "Council Bluffs", "Des Moines", "Boardman", "The Dalles", "Quincy", "Dalles", "Columbus", "Moses Lake",
]);

export type Geo = { country: string | null; region: string | null; city: string | null };
export const EMPTY_GEO: Geo = { country: null, region: null, city: null };

// The ~125 MB database is read into memory only for the duration of this call, then released.
export function lookupGeoBatch(ips: string[]): Map<string, Geo> {
  const result = new Map<string, Geo>();
  if (ips.length === 0 || !fs.existsSync(/*turbopackIgnore: true*/ DB_PATH)) return result;
  try {
    const reader = new Reader<CityResponse>(fs.readFileSync(/*turbopackIgnore: true*/ DB_PATH));
    for (const ip of ips) {
      try {
        const hit = ip ? reader.get(ip) : null;
        result.set(ip, {
          country: hit?.country?.names?.en ?? null,
          region: hit?.subdivisions?.[0]?.names?.en ?? null,
          city: hit?.city?.names?.en ?? null,
        });
      } catch {
        result.set(ip, EMPTY_GEO);
      }
    }
  } catch {}
  return result;
}

export function isDatacentre(geo: Geo): boolean {
  return geo.country === "United States" && !!geo.city && DATACENTRE_CITIES.has(geo.city);
}
