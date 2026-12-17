import { COOKIE } from "@/lib/admin-auth";

export async function POST() {
  return new Response(null, {
    status: 303,
    headers: { Location: "/admin/login", "Set-Cookie": `${COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax` },
  });
}
