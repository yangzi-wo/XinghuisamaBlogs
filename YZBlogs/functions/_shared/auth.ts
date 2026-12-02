export interface Env {
  DB: D1Database;
  CLOUD_BUCKET?: R2Bucket;
  GITHUB_CLIENT_ID?: string;
  GITHUB_CLIENT_SECRET?: string;
  DISCORD_CLIENT_ID?: string;
  DISCORD_CLIENT_SECRET?: string;
  ADMIN_GITHUB_ID?: string;
  RESEND_API_KEY?: string;
  ADMIN_API_TOKEN?: string;
}

export interface SessionUser {
  id: number;
  github_id: string;
  username: string;
  avatar_url: string;
  exp: number;
  level: number;
  checkin_streak: number;
  last_checkin_date: string | null;
  is_admin: number;
  is_banned?: number;
}

export const SESSION_COOKIE_NAME = "babel_session";
export const DAILY_CHECKIN_EXP = 30;
export const STREAK_7_BONUS_EXP = 60;
export const LEVEL_THRESHOLDS = [0, 80, 400, 1120, 2400, 4400, 7280, 11200, 16320, 22800];
export const LEVEL_TITLES = [
  "敬啟",
  "花水電車",
  "狼少年",
  "花降",
  "花青綠",
  "四瓣",
  "茜雲",
  "苦夏临风",
  "繁春倚水",
  "風華鳥月",
];

export function getLevelTitle(level: number): string {
  const idx = Math.max(1, Math.min(10, level)) - 1;
  return LEVEL_TITLES[idx] ?? "敬啟";
}

export function calculateLevel(exp: number): number {
  let lvl = 1;
  for (let i = 0; i < LEVEL_THRESHOLDS.length; i++) {
    if (exp >= LEVEL_THRESHOLDS[i]) {
      lvl = i + 1;
    }
  }
  return Math.min(lvl, 10);
}

export function getNextLevelExp(level: number): number | null {
  if (level >= 10) return null;
  return LEVEL_THRESHOLDS[level] ?? null;
}

export function getUtc8DateString(date = new Date()): string {
  const utc8 = new Date(date.getTime() + 8 * 60 * 60 * 1000);
  return utc8.toISOString().slice(0, 10);
}

export function getUtc8YesterdayString(date = new Date()): string {
  const yesterday = new Date(date.getTime() - 24 * 60 * 60 * 1000);
  return getUtc8DateString(yesterday);
}

export function jsonResponse(data: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "private, no-store",
      ...headers,
    },
  });
}

export function parseCookies(request: Request): Record<string, string> {
  const header = request.headers.get("Cookie") || "";
  const out: Record<string, string> = {};
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) out[key] = decodeURIComponent(val);
  }
  return out;
}

export function isValidSameOrigin(request: Request): boolean {
  const url = new URL(request.url);
  const origin = request.headers.get("Origin");
  if (origin) {
    return origin === url.origin;
  }
  const referer = request.headers.get("Referer");
  if (referer) {
    try {
      return new URL(referer).origin === url.origin;
    } catch {
      return false;
    }
  }
  return false;
}

export function randomHex(byteLength = 32): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function sha256Base64Url(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  const hash = await crypto.subtle.digest("SHA-256", data);
  const bytes = new Uint8Array(hash);
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function extractGeo(request: Request): { country: string; region: string; city: string; ip: string } {
  const cf = (request as Request & { cf?: { country?: string; region?: string; city?: string } }).cf;
  const country = String(cf?.country || request.headers.get("CF-IPCountry") || "").trim().slice(0, 16);
  const region = String(cf?.region || "").trim().slice(0, 64);
  const city = String(cf?.city || "").trim().slice(0, 64);
  const forwarded = request.headers.get("X-Forwarded-For")?.split(",")[0]?.trim() || "";
  const ip = String(request.headers.get("CF-Connecting-IP") || forwarded || "").trim().slice(0, 64);
  return { country, region, city, ip };
}

export async function getSessionUser(env: Env, request: Request): Promise<SessionUser | null> {
  const cookies = parseCookies(request);
  const sessionId = cookies[SESSION_COOKIE_NAME];
  if (!sessionId || !env.DB) return null;

  const row = await env.DB.prepare(
    `SELECT u.id, u.github_id, u.username, u.avatar_url, u.exp, u.level, u.checkin_streak, u.last_checkin_date, u.is_admin, u.is_banned
     FROM sessions s
     JOIN users u ON u.id = s.user_id
     WHERE s.id = ? AND s.expires_at > datetime('now')`
  )
    .bind(sessionId)
    .first<SessionUser>();

  if (!row) return null;
  if (row.is_banned === 1) {
    await env.DB.prepare("DELETE FROM sessions WHERE id = ?").bind(sessionId).run();
    return null;
  }

  return row;
}

/**
 * 常量时间字符串比较，防止 Token 校验产生时序侧信道
 */
function timingSafeEqualStr(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const bufA = enc.encode(a);
  const bufB = enc.encode(b);
  const maxLen = Math.max(bufA.length, bufB.length);
  let diff = bufA.length ^ bufB.length;
  for (let i = 0; i < maxLen; i++) {
    diff |= (bufA[i] ?? 0) ^ (bufB[i] ?? 0);
  }
  return diff === 0;
}

/**
 * 站长后台鉴权：支持线上管理员 Cookie 或本地管理器携带的 ADMIN_API_TOKEN
 */
export async function requireAdminOrToken(
  env: Env,
  request: Request
): Promise<{ actorUserId: number | null } | { error: Response }> {
  if (!env.DB) {
    return { error: jsonResponse({ error: "数据库未配置" }, 500) };
  }

  const authHeader = request.headers.get("Authorization") || "";
  if (authHeader.startsWith("Bearer ") && env.ADMIN_API_TOKEN) {
    const provided = authHeader.slice(7).trim();
    if (provided.length > 0 && timingSafeEqualStr(provided, env.ADMIN_API_TOKEN)) {
      const adminRow = await env.DB.prepare(
        "SELECT id FROM users WHERE is_admin = 1 ORDER BY id ASC LIMIT 1"
      ).first<{ id: number }>();
      return { actorUserId: adminRow?.id ?? null };
    }
  }

  if (!isValidSameOrigin(request)) {
    return { error: jsonResponse({ error: "未授权的访问请求" }, 403) };
  }
  const user = await getSessionUser(env, request);
  if (!user || user.is_admin !== 1) {
    return { error: jsonResponse({ error: "仅站长本人可执行此操作" }, 403) };
  }
  return { actorUserId: user.id };
}
