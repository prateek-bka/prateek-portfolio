import { isbot } from "isbot";
import { enqueueEvent, parseUserAgent, visitorHash } from "@/lib/analytics/db";

const ALLOWED = new Set([
  "page_view",
  "scroll_depth",
  "resume_download",
  "social_click",
  "email_click",
  "contact_submit",
  "command_menu",
]);
const SEARCH_HOSTS = ["google.", "bing.", "duckduckgo.", "yahoo.", "ecosia.", "baidu."];

const clip = (v: unknown, max = 300) => (typeof v === "string" && v ? v.slice(0, max) : null);

// Always 204: the browser never retries or shows an error; bad input is dropped.
export async function POST(req: Request) {
  try {
    const body = JSON.parse(await req.text());
    const event = clip(body.event, 40);
    const path = clip(body.path);
    const ua = req.headers.get("user-agent") ?? "";
    if (!event || !ALLOWED.has(event) || !path?.startsWith("/") || path.startsWith("/admin") || !ua || isbot(ua)) {
      return new Response(null, { status: 204 });
    }
    const ip = req.headers.get("cf-connecting-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "";
    const isEntry = body.isEntry === true;
    const referrerHost = clip(body.referrer, 120);
    const isSearch = !!referrerHost && SEARCH_HOSTS.some((h) => referrerHost.includes(h));
    enqueueEvent({
      event,
      path,
      label: clip(body.label, 120),
      visitor: visitorHash(ip, ua),
      isEntry,
      source: isEntry ? (clip(body.utmSource, 80) ?? referrerHost ?? "direct") : null,
      medium: isEntry ? (clip(body.utmMedium, 80) ?? (isSearch ? "organic" : referrerHost ? "referral" : "none")) : null,
      campaign: isEntry ? clip(body.utmCampaign, 120) : null,
      referrerHost: isEntry ? referrerHost : null,
      ...parseUserAgent(ua),
      ip,
    });
  } catch {}
  return new Response(null, { status: 204 });
}
