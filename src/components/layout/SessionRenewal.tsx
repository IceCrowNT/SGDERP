"use client";

import { useEffect } from "react";
import { renewBrowserSession } from "@/actions/auth";

/** Renew only while the authenticated workspace is visible, including after device sleep. */
export function SessionRenewal({ delayMs }: { delayMs: number }) {
  useEffect(() => {
    let due = Date.now() + delayMs;
    let timer: ReturnType<typeof setTimeout>;
    let pending = false;
    let stopped = false;

    function schedule() {
      clearTimeout(timer);
      if (stopped || pending || document.visibilityState !== "visible") return;
      timer = setTimeout(renew, Math.max(0, due - Date.now()));
    }

    async function renew() {
      if (document.visibilityState !== "visible" || stopped || pending) return;
      pending = true;
      try {
        const delay = await renewBrowserSession();
        if (delay === null) {
          stopped = true;
          return;
        }
        due = Date.now() + delay;
      } catch {
        due = Date.now() + 60_000;
      } finally {
        pending = false;
        schedule();
      }
    }

    schedule();
    document.addEventListener("visibilitychange", schedule);
    window.addEventListener("pageshow", schedule);
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", schedule);
      window.removeEventListener("pageshow", schedule);
    };
  }, [delayMs]);

  return null;
}
