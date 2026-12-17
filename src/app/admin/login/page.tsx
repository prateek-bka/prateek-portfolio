import type { Metadata } from "next";
import { Suspense } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export const metadata: Metadata = { title: "Admin", robots: { index: false, follow: false } };

const ERRORS: Record<string, string> = {
  code: "Wrong or expired code.",
  locked: "Too many attempts — try again in 15 minutes.",
  mail: "Couldn't send the email — try again.",
  setup: "Email sign-in isn't configured on the server.",
};

async function Form({ searchParams }: { searchParams: PageProps<"/admin/login">["searchParams"] }) {
  const { step, error } = await searchParams;
  const message = typeof error === "string" ? ERRORS[error] : null;
  const awaitingCode = step === "code" || error === "code";
  return (
    <>
      {awaitingCode ? (
        <form method="post" action="/api/admin/login" className="space-y-4">
          <p className="text-sm text-muted-foreground">We emailed a 6-digit code. It expires in 10 minutes.</p>
          <Input
            name="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="\d{6}"
            maxLength={6}
            placeholder="123456"
            autoFocus
            required
            aria-label="Sign-in code"
            className="text-center font-mono tracking-[0.5em]"
          />
          <Button type="submit" variant="brand" className="w-full">
            Sign in
          </Button>
        </form>
      ) : null}
      {message && <p className="text-sm text-destructive">{message}</p>}
      <form method="post" action="/api/admin/otp">
        <Button type="submit" variant={awaitingCode ? "ghost" : "brand"} className="w-full">
          {awaitingCode ? "Send a new code" : "Email me a sign-in code"}
        </Button>
      </form>
    </>
  );
}

export default function Page(props: PageProps<"/admin/login">) {
  return (
    <div className="mx-auto flex min-h-[60vh] max-w-sm items-center px-6">
      <div className="glass w-full space-y-4 rounded-3xl p-8">
        <h1 className="font-display text-2xl font-semibold">Admin</h1>
        <Suspense>
          <Form searchParams={props.searchParams} />
        </Suspense>
      </div>
    </div>
  );
}
