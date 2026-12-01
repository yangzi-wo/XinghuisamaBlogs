import { Env, SessionUser, getSessionUser, isValidSameOrigin, jsonResponse } from "./auth";

export type CloudScope = "public" | "private";

export const FOLDER_MARKER = ".folder";

// Cloudflare R2 免费存储额度为十进制 10 GB（10 * 1000^3 字节）
export const QUOTA_DISPLAY_BYTES = 10_000_000_000;
// 硬性安全上传阈值：9.8 GB（预留 200 MB 缓冲，杜绝意外超额扣费）
export const QUOTA_LIMIT_BYTES = 9_800_000_000;
// 单次直传上限：50 MB；超过该体积前端自动切换 R2 分片上传
export const SINGLE_UPLOAD_LIMIT_BYTES = 50 * 1024 * 1024;
// 分片上传单文件最大支持：2 GB
export const MAX_MULTIPART_FILE_BYTES = 2_000_000_000;
// 分片大小：10 MiB（R2 要求非尾片 >= 5 MiB）
export const MULTIPART_CHUNK_BYTES = 10 * 1024 * 1024;

export interface BucketQuota {
  usedBytes: number;
  limitBytes: number;
  displayLimitBytes: number;
  remainingBytes: number;
  objectCount: number;
}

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
 * 统计整个 R2 存储桶的真实占用字节数，确保与 Cloudflare 10 GB 免费额度严格对齐
 */
export async function calculateBucketQuota(bucket: R2Bucket): Promise<BucketQuota> {
  let usedBytes = 0;
  let objectCount = 0;
  let cursor: string | undefined;
  let guard = 0;

  do {
    const listed = await bucket.list({ limit: 1000, cursor });
    for (const obj of listed.objects || []) {
      usedBytes += obj.size || 0;
      objectCount++;
    }
    cursor = listed.truncated ? listed.cursor : undefined;
    guard++;
  } while (cursor && guard < 25);

  return {
    usedBytes,
    limitBytes: QUOTA_LIMIT_BYTES,
    displayLimitBytes: QUOTA_DISPLAY_BYTES,
    remainingBytes: Math.max(0, QUOTA_LIMIT_BYTES - usedBytes),
    objectCount,
  };
}

/**
 * 检查写入指定大小文件后是否会触发 9.8 GB 硬熔断阈值（覆盖同名文件时扣除旧文件体积）
 */
export async function checkQuotaForUpload(
  bucket: R2Bucket,
  r2Key: string,
  incomingSize: number
): Promise<{ ok: true; quota: BucketQuota } | { ok: false; response: Response }> {
  const [quota, existing] = await Promise.all([
    calculateBucketQuota(bucket),
    bucket.head(r2Key),
  ]);
  const existingSize = existing?.size || 0;
  const projectedBytes = quota.usedBytes - existingSize + incomingSize;

  if (projectedBytes > QUOTA_LIMIT_BYTES) {
    return {
      ok: false,
      response: jsonResponse(
        {
          error: "存储空间不足：上传后将超过 9.8 GB 安全阈值（免费额度 10 GB），请先清理旧文件后再试。",
          quota,
        },
        507
      ),
    };
  }

  return { ok: true, quota };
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
