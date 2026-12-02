"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

export default function TrafficTracker() {
  const pathname = usePathname();

  useEffect(() => {
    if (typeof window === "undefined") return;
    const host = window.location.hostname;
    if (host === "localhost" || host === "127.0.0.1") return;

    const currentPath = pathname || "/";
    const cacheKey = `yz-traffic-hit:${currentPath}`;
    try {
      if (sessionStorage.getItem(cacheKey)) return;
      sessionStorage.setItem(cacheKey, "1");
    } catch {
      // sessionStorage 不可用时仍尝试上报
    }

    fetch("/api/analytics/hit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path: currentPath }),
      keepalive: true,
    }).catch(() => {});
  }, [pathname]);

  return null;
}
