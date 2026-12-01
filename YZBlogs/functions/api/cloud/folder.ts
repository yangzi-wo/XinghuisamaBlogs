import { Env, jsonResponse } from "../../_shared/auth";
import {
  FOLDER_MARKER,
  buildR2Key,
  parseScope,
  requireAdminWrite,
  sanitizeEntryName,
  sanitizePrefix,
} from "../../_shared/cloud";

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const auth = await requireAdminWrite(env, request);
  if ("error" in auth) return auth.error;

  let body: { scope?: string; prefix?: string; name?: string };
  try {
    body = (await request.json()) as { scope?: string; prefix?: string; name?: string };
  } catch {
    return jsonResponse({ error: "请求体不是有效的 JSON" }, 400);
  }

  const scope = parseScope(body.scope);
  const prefix = sanitizePrefix(body.prefix);
  const name = sanitizeEntryName(body.name);

  if (prefix === null) {
    return jsonResponse({ error: "父目录路径不合法" }, 400);
  }
  if (!name) {
    return jsonResponse({ error: "文件夹名称不合法（不可为空或包含斜杠）" }, 400);
  }

  const markerKey = buildR2Key(scope, `${prefix}${name}/${FOLDER_MARKER}`);
  await env.CLOUD_BUCKET!.put(markerKey, new Uint8Array(0), {
    httpMetadata: { contentType: "application/x-directory" },
  });

  return jsonResponse({
    ok: true,
    scope,
    folder: {
      name,
      prefix: `${prefix}${name}/`,
    },
  });
};
