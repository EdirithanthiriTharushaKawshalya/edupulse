"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@edupulse/ui";
import { refreshActivityAction } from "@/lib/auth/actions";

export function SessionActivity({ initialExpiry }: { initialExpiry: number }) {
  const [expiry, setExpiry] = useState(initialExpiry);
  const [warning, setWarning] = useState(false);
  const lastRefresh = useRef(0);

  useEffect(() => {
    if (!expiry) return;
    const warningTimer = window.setTimeout(() => setWarning(true), Math.max(0, expiry - Date.now() - 120000));
    const expiryTimer = window.setTimeout(() => window.location.replace("/login"), Math.max(0, expiry - Date.now()));
    return () => {
      window.clearTimeout(warningTimer);
      window.clearTimeout(expiryTimer);
    };
  }, [expiry]);

  useEffect(() => {
    async function onActivity() {
      const now = Date.now();
      if (now - lastRefresh.current < 60000) return;
      lastRefresh.current = now;
      const refreshed = await refreshActivityAction();
      if (refreshed) {
        setExpiry(refreshed);
        setWarning(false);
      }
    }
    window.addEventListener("pointerdown", onActivity);
    window.addEventListener("keydown", onActivity);
    return () => {
      window.removeEventListener("pointerdown", onActivity);
      window.removeEventListener("keydown", onActivity);
    };
  }, []);

  if (!warning) return null;

  async function extend() {
    const refreshed = await refreshActivityAction();
    if (!refreshed) return;
    lastRefresh.current = Date.now();
    setWarning(false);
    setExpiry(refreshed);
  }

  return <aside className="my-4 flex flex-wrap items-center gap-3 rounded-lg border border-border bg-card p-4">
    <p role="status" className="text-sm">Your session will expire soon due to inactivity.</p>
    <Button onClick={extend}>Stay signed in</Button>
  </aside>;
}
