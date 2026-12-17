import { COOKIE, MAX_AGE, makeToken, checkOtp } from "@/lib/admin-auth";

const fails = new Map<string, number[]>();
const WINDOW_MS = 15 * 60 * 1000;

export async function POST(req: Request) {
  const ip = req.headers.get("cf-connecting-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "unknown";
  const now = Date.now();
  const recent = (fails.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  const back = (error: string) => new Response(null, { status: 303, headers: { Location: `/admin/login?error=${error}` } });
  if (recent.length >= 5) return back("locked");

  const form = await req.formData().catch(() => null);
  if (!checkOtp(String(form?.get("code") ?? "").trim())) {
    recent.push(now);
    fails.set(ip, recent);
    return back("code");
  }
  return new Response(null, {
    status: 303,
    headers: {
      Location: "/admin/analytics",
      "Set-Cookie": `${COOKIE}=${makeToken()}; Path=/; Max-Age=${MAX_AGE}; HttpOnly; Secure; SameSite=Lax`,
    },
  });
}
