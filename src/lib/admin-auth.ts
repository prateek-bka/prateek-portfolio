import { createHmac, timingSafeEqual } from "node:crypto";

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

export function passwordMatches(input: string): boolean {
  const pw = process.env.ADMIN_PASSWORD;
  if (!pw) return false;
  const a = createHmac("sha256", "pw").update(input).digest();
  const b = createHmac("sha256", "pw").update(pw).digest();
  return timingSafeEqual(a, b);
}
