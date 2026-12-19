"use client";

import { sendGAEvent } from "@next/third-parties/google";

const ENTRY_KEY = "pa_session_started";

// Visit any page with ?notrack=1 once to keep your own visits out of the numbers (?notrack=0 undoes it).
export function track(event: string, label?: string, path = window.location.pathname) {
  try {
    const q = new URLSearchParams(window.location.search);
    if (q.get("notrack") === "1") localStorage.setItem("pa_ignore", "1");
    if (q.get("notrack") === "0") localStorage.removeItem("pa_ignore");
    if (localStorage.getItem("pa_ignore") || path.startsWith("/admin")) return;
    if (event !== "page_view") sendGa(event, { label: label ?? "", page_path: path });

    let isEntry = false;
    if (event === "page_view" && !sessionStorage.getItem(ENTRY_KEY)) {
      sessionStorage.setItem(ENTRY_KEY, "1");
      isEntry = true;
    }
    let referrer = "";
    try {
      referrer = document.referrer ? new URL(document.referrer).hostname.replace(/^www\./, "") : "";
    } catch {}
    if (referrer === window.location.hostname.replace(/^www\./, "")) referrer = "";

    const payload = JSON.stringify({
      event,
      path,
      label,
      isEntry,
      referrer,
      utmSource: q.get("utm_source"),
      utmMedium: q.get("utm_medium"),
      utmCampaign: q.get("utm_campaign"),
    });
    if (navigator.sendBeacon) navigator.sendBeacon("/api/track", payload);
    else void fetch("/api/track", { method: "POST", body: payload, keepalive: true });
  } catch {}
}

// GA4 loads lazily (see DeferredAnalytics), so events fired before it has initialised are
// queued here and replayed by flushPendingGaEvents(). Page views are sent by GA itself.
const pendingGa: [string, Record<string, string>][] = [];

function gaInitialised(): boolean {
  const layer = (window as unknown as { dataLayer?: unknown[] }).dataLayer;
  return Array.isArray(layer) && layer.length > 0;
}

function sendGa(name: string, params: Record<string, string>) {
  if (gaInitialised()) sendGAEvent("event", name, params);
  else pendingGa.push([name, params]);
}

export function flushPendingGaEvents(): boolean {
  if (!gaInitialised()) return false;
  for (const [name, params] of pendingGa.splice(0)) sendGAEvent("event", name, params);
  return true;
}

export const trackingDisabled = () => {
  try {
    return !!localStorage.getItem("pa_ignore");
  } catch {
    return false;
  }
};
