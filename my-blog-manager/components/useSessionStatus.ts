"use client";

import { useEffect, useState } from "react";

/**
 * 全站共享的登录状态（前端访问控制用）
 * - 每次页面加载只请求一次 /api/session，多个组件共用同一个 Promise，避免重复请求
 * - 注意：这是前端层面的展示控制，不是服务端鉴权
 */

export interface SessionStatus {
  loaded: boolean;
  authenticated: boolean;
}

// 无需登录即可访问的栏目（首页、友链、关于）
export const PUBLIC_PATHS = ["/", "/friends", "/about"];

export function normalizePath(pathname: string | null | undefined): string {
  if (!pathname) return "/";
  const trimmed = pathname.replace(/\/+$/, "");
  return trimmed === "" ? "/" : trimmed;
}

export function isPublicPath(pathname: string | null | undefined): boolean {
  return PUBLIC_PATHS.includes(normalizePath(pathname));
}

let sessionPromise: Promise<boolean> | null = null;
let cachedResult: boolean | null = null;

function isLocalPreviewHost(): boolean {
  if (typeof window === "undefined") return false;
  const host = window.location.hostname;
  // 本地 next dev 没有 Cloudflare Pages Functions，/api/session 不存在，直接放行方便预览
  return host === "localhost" || host === "127.0.0.1";
}

function fetchSessionOnce(): Promise<boolean> {
  if (cachedResult !== null) return Promise.resolve(cachedResult);
  if (!sessionPromise) {
    sessionPromise = (async () => {
      if (isLocalPreviewHost()) return true;
      try {
        const res = await fetch("/api/session", { credentials: "same-origin", cache: "no-store" });
        if (!res.ok) return false;
        const data = (await res.json()) as { authenticated?: boolean };
        return Boolean(data.authenticated);
      } catch {
        return false;
      }
    })().then((result) => {
      cachedResult = result;
      return result;
    });
  }
  return sessionPromise;
}

export function useSessionStatus(): SessionStatus {
  const [status, setStatus] = useState<SessionStatus>(() =>
    cachedResult !== null ? { loaded: true, authenticated: cachedResult } : { loaded: false, authenticated: false }
  );

  useEffect(() => {
    let cancelled = false;
    fetchSessionOnce().then((authenticated) => {
      if (!cancelled) setStatus({ loaded: true, authenticated });
    });
    return () => {
      cancelled = true;
    };
  }, []);

  return status;
}
