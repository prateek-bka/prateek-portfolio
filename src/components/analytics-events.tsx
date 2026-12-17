"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { track } from "@/lib/events";

const DEPTHS = [25, 50, 75, 90];

export function AnalyticsEvents() {
  const pathname = usePathname();

  useEffect(() => {
    track("page_view", undefined, pathname);
  }, [pathname]);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a) return;
      if (a.protocol === "mailto:") return track("email_click");
      if (/\.pdf$/i.test(a.pathname) && a.origin === location.origin) return track("resume_download", a.pathname);
      if (a.origin !== location.origin && a.protocol.startsWith("http")) {
        track("social_click", a.hostname.replace(/^www\./, ""));
      }
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);

  useEffect(() => {
    const fired = new Set<number>();
    let ticking = false;
    const check = () => {
      ticking = false;
      const scrollable = document.documentElement.scrollHeight - window.innerHeight;
      if (scrollable <= 0) return;
      const percent = (window.scrollY / scrollable) * 100;
      for (const d of DEPTHS) {
        if (percent >= d && !fired.has(d)) {
          fired.add(d);
          track("scroll_depth", String(d), pathname);
        }
      }
    };
    const onScroll = () => {
      if (!ticking) {
        ticking = true;
        requestAnimationFrame(check);
      }
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [pathname]);

  return null;
}
