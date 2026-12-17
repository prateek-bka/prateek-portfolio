"use client";

const ENTRY_KEY = "pa_session_started";

// Visit any page with ?notrack=1 once to keep your own visits out of the numbers (?notrack=0 undoes it).
export function track(event: string, label?: string, path = window.location.pathname) {
  try {
    const q = new URLSearchParams(window.location.search);
    if (q.get("notrack") === "1") localStorage.setItem("pa_ignore", "1");
    if (q.get("notrack") === "0") localStorage.removeItem("pa_ignore");
    if (localStorage.getItem("pa_ignore") || path.startsWith("/admin")) return;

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
