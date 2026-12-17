import nodemailer from "nodemailer";
import { issueOtp } from "@/lib/admin-auth";

// Emails a one-time sign-in code to ADMIN_EMAIL via the same Gmail SMTP login as the contact form.
export async function POST() {
  const to = process.env.ADMIN_EMAIL;
  const { GMAIL_USER, GMAIL_APP_PASSWORD } = process.env;
  const back = (q: string) => new Response(null, { status: 303, headers: { Location: `/admin/login${q}` } });
  if (!to || !GMAIL_USER || !GMAIL_APP_PASSWORD) return back("?error=setup");

  const code = issueOtp();
  if (!code) return back("?error=locked");

  const mail = nodemailer.createTransport({
    host: "smtp.gmail.com",
    port: 465,
    secure: true,
    auth: { user: GMAIL_USER, pass: GMAIL_APP_PASSWORD.replace(/\s/g, "") },
  });
  try {
    await mail.sendMail({
      from: `"prateekagrawal.com" <${GMAIL_USER}>`,
      to,
      subject: `Your sign-in code: ${code}`,
      text: `Your analytics sign-in code is ${code}. It expires in 10 minutes.`,
    });
  } catch {
    return back("?error=mail");
  }
  return back("?step=code");
}
