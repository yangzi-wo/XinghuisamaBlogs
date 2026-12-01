import { Env, getSessionUser, jsonResponse } from "../../_shared/auth";
import {
  FOLDER_MARKER,
  buildR2Key,
  buildR2Root,
  calculateBucketQuota,
  parseScope,
  sanitizePrefix,
} from "../../_shared/cloud";

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const url = new URL(request.url);
  const scope = parseScope(url.searchParams.get("scope"));
  const prefix = sanitizePrefix(url.searchParams.get("prefix"));

  if (prefix === null) {
    return jsonResponse({ error: "目录路径不合法" }, 400);
  }

  const user = await getSessionUser(env, request);
  const isAdmin = Boolean(user && user.is_admin === 1);

  if (scope === "private" && !isAdmin) {
    return jsonResponse({ error: "私密空间仅站长登录后可见", is_admin: false }, 403);
  }

  if (!env.CLOUD_BUCKET) {
    return jsonResponse({
      r2_configured: false,
      scope,
      prefix,
      is_admin: isAdmin,
      folders: [],
      files: [],
      quota: null,
    });
  }

  const root = buildR2Root(scope);
  const fullPrefix = buildR2Key(scope, prefix);

  const foldersSet = new Set<string>();
  const files: Array<{
    key: string;
    name: string;
    size: number;
    uploaded: string;
    contentType: string;
  }> = [];

  let cursor: string | undefined;
  let guard = 0;

  // 仅站长登录后统计全桶容量，访客端不返回任何空间占用信息（同时节省 R2 list 次数）
  const quotaPromise = isAdmin ? calculateBucketQuota(env.CLOUD_BUCKET) : Promise.resolve(null);

  do {
    const listed = await env.CLOUD_BUCKET.list({
      prefix: fullPrefix,
      delimiter: "/",
      limit: 500,
      cursor,
    });

    for (const dirPrefix of listed.delimitedPrefixes || []) {
      if (!dirPrefix.startsWith(fullPrefix)) continue;
      const folderName = dirPrefix.slice(fullPrefix.length).replace(/\/$/, "");
      if (folderName && folderName !== FOLDER_MARKER) {
        foldersSet.add(folderName);
      }
    }

    for (const obj of listed.objects || []) {
      if (!obj.key.startsWith(fullPrefix)) continue;
      const name = obj.key.slice(fullPrefix.length);
      if (!name || name === FOLDER_MARKER || name.includes("/")) continue;
      files.push({
        key: obj.key.slice(root.length),
        name,
        size: obj.size,
        uploaded: obj.uploaded instanceof Date ? obj.uploaded.toISOString() : String(obj.uploaded || ""),
        contentType: obj.httpMetadata?.contentType || "application/octet-stream",
      });
    }

    cursor = listed.truncated ? listed.cursor : undefined;
    guard++;
  } while (cursor && guard < 10);

  const quota = await quotaPromise;

  const folders = Array.from(foldersSet)
    .sort((a, b) => a.localeCompare(b, "zh-CN"))
    .map((name) => ({
      name,
      prefix: `${prefix}${name}/`,
    }));

  files.sort((a, b) => b.uploaded.localeCompare(a.uploaded));

  return jsonResponse({
    r2_configured: true,
    scope,
    prefix,
    is_admin: isAdmin,
    folders,
    files,
    quota,
  });
};
