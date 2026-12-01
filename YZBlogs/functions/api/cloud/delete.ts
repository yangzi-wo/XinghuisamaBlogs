import { Env, jsonResponse } from "../../_shared/auth";
import {
  buildR2Key,
  parseScope,
  requireAdminWrite,
  sanitizePrefix,
  sanitizeRelativeKey,
} from "../../_shared/cloud";

export const onRequestDelete: PagesFunction<Env> = async ({ request, env }) => {
  const auth = await requireAdminWrite(env, request);
  if ("error" in auth) return auth.error;

  let body: { scope?: string; key?: string; isFolder?: boolean };
  try {
    body = (await request.json()) as { scope?: string; key?: string; isFolder?: boolean };
  } catch {
    return jsonResponse({ error: "请求体不是有效的 JSON" }, 400);
  }

  const scope = parseScope(body.scope);

  if (body.isFolder) {
    const folderPrefix = sanitizePrefix(body.key);
    if (!folderPrefix) {
      return jsonResponse({ error: "无法删除根目录或非法目录路径" }, 400);
    }

    const fullPrefix = buildR2Key(scope, folderPrefix);
    let cursor: string | undefined;
    let deletedCount = 0;

    do {
      const listed = await env.CLOUD_BUCKET!.list({
        prefix: fullPrefix,
        limit: 500,
        cursor,
      });
      const keys = listed.objects.map((o) => o.key);
      if (keys.length > 0) {
        await env.CLOUD_BUCKET!.delete(keys);
        deletedCount += keys.length;
      }
      cursor = listed.truncated ? listed.cursor : undefined;
    } while (cursor);

    return jsonResponse({ ok: true, deletedCount });
  }

  const relKey = sanitizeRelativeKey(body.key);
  if (!relKey) {
    return jsonResponse({ error: "文件路径不合法" }, 400);
  }

  await env.CLOUD_BUCKET!.delete(buildR2Key(scope, relKey));
  return jsonResponse({ ok: true, deletedCount: 1 });
};
