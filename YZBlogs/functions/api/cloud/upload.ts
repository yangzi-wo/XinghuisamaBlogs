import { Env, jsonResponse } from "../../_shared/auth";
import {
  MAX_UPLOAD_BYTES,
  buildR2Key,
  parseScope,
  requireAdminWrite,
  sanitizeEntryName,
  sanitizePrefix,
} from "../../_shared/cloud";

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const auth = await requireAdminWrite(env, request);
  if ("error" in auth) return auth.error;

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return jsonResponse({ error: "无法解析上传表单数据" }, 400);
  }

  const scope = parseScope(String(formData.get("scope") || "public"));
  const prefix = sanitizePrefix(String(formData.get("prefix") || ""));
  const fileField = formData.get("file");

  if (prefix === null) {
    return jsonResponse({ error: "目标目录路径不合法" }, 400);
  }
  if (!(fileField instanceof File)) {
    return jsonResponse({ error: "请选择要上传的文件" }, 400);
  }
  if (fileField.size > MAX_UPLOAD_BYTES) {
    return jsonResponse({ error: "单个文件不能超过 100 MB" }, 413);
  }

  const safeName = sanitizeEntryName(fileField.name);
  if (!safeName) {
    return jsonResponse({ error: "文件名不合法" }, 400);
  }

  const relativeKey = `${prefix}${safeName}`;
  const r2Key = buildR2Key(scope, relativeKey);
  const contentType = fileField.type || "application/octet-stream";

  await env.CLOUD_BUCKET!.put(r2Key, fileField.stream(), {
    httpMetadata: { contentType },
  });

  return jsonResponse({
    ok: true,
    scope,
    file: {
      key: relativeKey,
      name: safeName,
      size: fileField.size,
      contentType,
      uploaded: new Date().toISOString(),
    },
  });
};
