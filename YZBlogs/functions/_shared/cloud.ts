import { Env, SessionUser, getSessionUser, isValidSameOrigin, jsonResponse } from "./auth";

export type CloudScope = "public" | "private";

export const FOLDER_MARKER = ".folder";
export const MAX_UPLOAD_BYTES = 100 * 1024 * 1024; // 100 MB (Cloudflare Workers 单次请求上限)

export function parseScope(raw: string | null | undefined): CloudScope {
  return raw === "private" ? "private" : "public";
}

/**
 * 清洗并校验相对目录前缀，防止路径穿越（Path Traversal）
 * 返回 ""（根目录）或以 "/" 结尾的安全相对路径（如 "notes/net/"）
 */
export function sanitizePrefix(raw: string | null | undefined): string | null {
  if (!raw) return "";
  const trimmed = raw.trim().replace(/^\/+|\/+$/g, "");
  if (!trimmed) return "";
  if (trimmed.includes("\\") || /[\x00-\x1f\x7f]/.test(trimmed)) return null;

  const segments = trimmed.split("/").filter(Boolean);
  for (const seg of segments) {
    if (seg === "." || seg === ".." || seg === FOLDER_MARKER || seg.length > 120) {
      return null;
    }
  }
  return `${segments.join("/")}/`;
}

/**
 * 清洗单个文件名或文件夹名，禁止包含路径分隔符与保留字
 */
export function sanitizeEntryName(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const name = raw.trim();
  if (!name || name.length > 180) return null;
  if (name === "." || name === ".." || name === FOLDER_MARKER) return null;
  if (name.includes("/") || name.includes("\\") || /[\x00-\x1f\x7f]/.test(name)) {
    return null;
  }
  return name;
}

/**
 * 校验相对文件/目录 Key（相对于 cloud/<scope>/）
 */
export function sanitizeRelativeKey(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const cleaned = raw.trim().replace(/^\/+/, "");
  if (!cleaned || cleaned.includes("\\") || /[\x00-\x1f\x7f]/.test(cleaned)) return null;
  const segments = cleaned.split("/");
  for (const seg of segments) {
    if (!seg || seg === "." || seg === "..") return null;
  }
  return segments.join("/");
}

export function buildR2Root(scope: CloudScope): string {
  return `cloud/${scope}/`;
}

export function buildR2Key(scope: CloudScope, relativePath: string): string {
  return `${buildR2Root(scope)}${relativePath}`;
}

/**
 * 校验管理员写权限（同源校验 + GitHub OAuth 管理员会话）
 */
export async function requireAdminWrite(
  env: Env,
  request: Request
): Promise<{ user: SessionUser } | { error: Response }> {
  if (!env.CLOUD_BUCKET) {
    return { error: jsonResponse({ error: "云盘存储桶 CLOUD_BUCKET 尚未绑定" }, 503) };
  }
  if (!isValidSameOrigin(request)) {
    return { error: jsonResponse({ error: "非法跨站请求" }, 403) };
  }
  const user = await getSessionUser(env, request);
  if (!user) {
    return { error: jsonResponse({ error: "请先使用站长 GitHub 账号登录" }, 401) };
  }
  if (user.is_admin !== 1) {
    return { error: jsonResponse({ error: "仅站长本人可执行云盘写入或删除操作" }, 403) };
  }
  return { user };
}
