"use client";

import { useEffect, useState } from "react";
import Script from "next/script";
import { usePathname } from "next/navigation";
import { GoogleAnalytics } from "@next/third-parties/google";
import { flushPendingGaEvents, trackingDisabled } from "@/lib/events";

// Public identifiers (they are visible in any page's source by design).
const GA_ID = "G-00DZBGXLRT";
const CLARITY_ID = "zvksiongkl";
// Fallback so a visitor who never scrolls or taps is still counted.
const FALLBACK_MS = 8000;

// Google Analytics and Clarity cost main-thread time, so they load only after the page is
// interactive: on the first scroll / tap / key press, or after FALLBACK_MS. Events fired before GA
// is ready are queued by lib/events.ts and replayed once it initialises. The first-party tracker
// is unaffected and records every visit at once. Skipped for the admin pages and for browsers
// that visited ?notrack=1.
export function DeferredAnalytics() {
  const pathname = usePathname();
  const [ready, setReady] = useState(false);
  const skip = pathname.startsWith("/admin");

  useEffect(() => {
    if (ready || skip || trackingDisabled()) return;
    const events = ["pointerdown", "keydown", "scroll", "touchstart"] as const;
    const start = () => setReady(true);
    events.forEach((e) => window.addEventListener(e, start, { once: true, passive: true }));
    const timer = setTimeout(start, FALLBACK_MS);
    return () => {
      events.forEach((e) => window.removeEventListener(e, start));
      clearTimeout(timer);
    };
  }, [ready, skip]);

  useEffect(() => {
    if (!ready) return;
    let tries = 0;
    const poll = setInterval(() => {
      tries += 1;
      if (flushPendingGaEvents() || tries > 40) clearInterval(poll);
    }, 250);
    return () => clearInterval(poll);
  }, [ready]);

  if (!ready || skip || trackingDisabled()) return null;
  return (
    <>
      <GoogleAnalytics gaId={GA_ID} />
      <Script id="ms-clarity" strategy="afterInteractive">
        {`(function(c,l,a,r,i,t,y){c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};t=l.createElement(r);t.async=1;t.src="https://www.clarity.ms/tag/"+i;y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y);})(window,document,"clarity","script","${CLARITY_ID}");`}
      </Script>
    </>
  );
}
