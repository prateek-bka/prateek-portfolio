import type { Metadata } from "next";
import { Suspense } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export const metadata: Metadata = { title: "Admin", robots: { index: false, follow: false } };

async function Error({ searchParams }: { searchParams: PageProps<"/admin/login">["searchParams"] }) {
  const error = (await searchParams).error;
  if (!error) return null;
  return (
    <p className="text-sm text-destructive">
      {error === "locked" ? "Too many attempts — try again in 15 minutes." : "Wrong password."}
    </p>
  );
}

export default function Page(props: PageProps<"/admin/login">) {
  return (
    <div className="mx-auto flex min-h-[60vh] max-w-sm items-center px-6">
      <form method="post" action="/api/admin/login" className="glass w-full space-y-4 rounded-3xl p-8">
        <h1 className="font-display text-2xl font-semibold">Admin</h1>
        <Input type="password" name="password" placeholder="Password" autoFocus required aria-label="Password" />
        <Suspense>
          <Error searchParams={props.searchParams} />
        </Suspense>
        <Button type="submit" variant="brand" className="w-full">
          Sign in
        </Button>
      </form>
    </div>
  );
}
