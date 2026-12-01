import { Env, getSessionUser, jsonResponse } from "../../_shared/auth";
import { buildR2Key, parseScope, sanitizeRelativeKey } from "../../_shared/cloud";

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const url = new URL(request.url);
  const scope = parseScope(url.searchParams.get("scope"));
  const relKey = sanitizeRelativeKey(url.searchParams.get("key"));
  const forceDownload = url.searchParams.get("download") === "1";

  if (!relKey) {
    return jsonResponse({ error: "文件路径不合法" }, 400);
  }
  if (!env.CLOUD_BUCKET) {
    return jsonResponse({ error: "云盘存储桶尚未绑定" }, 503);
  }

  if (scope === "private") {
    const user = await getSessionUser(env, request);
    if (!user || user.is_admin !== 1) {
      return jsonResponse({ error: "私密文件仅站长登录后可访问" }, 403);
    }
  }

  const r2Key = buildR2Key(scope, relKey);
  const obj = await env.CLOUD_BUCKET.get(r2Key);
  if (!obj) {
    return jsonResponse({ error: "文件不存在或已被删除" }, 404);
  }

  const filename = relKey.split("/").pop() || "download";
  const encodedName = encodeURIComponent(filename);
  const headers = new Headers();
  obj.writeHttpMetadata(headers);
  if (!headers.get("Content-Type")) {
    headers.set("Content-Type", "application/octet-stream");
  }
  headers.set("Content-Length", String(obj.size));
  headers.set("ETag", obj.httpEtag);
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set(
    "Content-Disposition",
    `${forceDownload ? "attachment" : "inline"}; filename*=UTF-8''${encodedName}`
  );
  headers.set(
    "Cache-Control",
    scope === "private" ? "private, no-store" : "public, max-age=3600"
  );

  return new Response(obj.body, { status: 200, headers });
};
