import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { connection } from "next/server";

export const COOKIE = "pa_admin";
export const MAX_AGE = 60 * 60 * 24 * 14;

const sign = (exp: string) => createHmac("sha256", process.env.SESSION_SECRET ?? "").update(exp).digest("hex");

export function makeToken(): string {
  const exp = String(Date.now() + MAX_AGE * 1000);
  return `${exp}.${sign(exp)}`;
}

export function validToken(token: string | undefined): boolean {
  if (!token || !process.env.SESSION_SECRET) return false;
  const [exp, sig] = token.split(".");
  if (!exp || !sig || Number(exp) < Date.now()) return false;
  const want = Buffer.from(sign(exp));
  const got = Buffer.from(sig);
  return want.length === got.length && timingSafeEqual(want, got);
}

const OTP_TTL_MS = 10 * 60 * 1000;
const g = globalThis as unknown as {
  __otp?: { hash: string; exp: number; tries: number };
  __otpRequests?: number[];
};

const hashCode = (code: string) => createHmac("sha256", process.env.SESSION_SECRET ?? "").update(`otp|${code}`).digest("hex");

// Returns a fresh 6-digit code, or null when asked for too many in 15 minutes.
export function issueOtp(): string | null {
  const now = Date.now();
  const recent = (g.__otpRequests ?? []).filter((t) => now - t < 15 * 60 * 1000);
  if (recent.length >= 3 || !process.env.SESSION_SECRET) return null;
  g.__otpRequests = [...recent, now];
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  g.__otp = { hash: hashCode(code), exp: now + OTP_TTL_MS, tries: 0 };
  return code;
}

// Single use; five wrong guesses burn the code.
export function checkOtp(input: string): boolean {
  const otp = g.__otp;
  if (!otp || otp.exp < Date.now() || !/^\d{6}$/.test(input)) return false;
  if (++otp.tries > 5) {
    g.__otp = undefined;
    return false;
  }
  const want = Buffer.from(otp.hash);
  const got = Buffer.from(hashCode(input));
  if (!timingSafeEqual(want, got)) return false;
  g.__otp = undefined;
  return true;
}

export async function requireAdmin(): Promise<void> {
  await connection();
  if (!validToken((await cookies()).get(COOKIE)?.value)) redirect("/admin/login");
}
