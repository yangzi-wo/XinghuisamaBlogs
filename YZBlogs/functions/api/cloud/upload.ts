import { Env, jsonResponse } from "../../_shared/auth";
import {
  SINGLE_UPLOAD_LIMIT_BYTES,
  buildR2Key,
  checkQuotaForUpload,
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
  if (fileField.size > SINGLE_UPLOAD_LIMIT_BYTES) {
    return jsonResponse({ error: "超过 50 MB 的文件请走分片上传通道" }, 413);
  }

  const safeName = sanitizeEntryName(fileField.name);
  if (!safeName) {
    return jsonResponse({ error: "文件名不合法" }, 400);
  }

  const relativeKey = `${prefix}${safeName}`;
  const r2Key = buildR2Key(scope, relativeKey);

  // 硬性配额校验（9.8 GB 熔断保护）
  const quotaCheck = await checkQuotaForUpload(env.CLOUD_BUCKET!, r2Key, fileField.size);
  if (!quotaCheck.ok) {
    return quotaCheck.response;
  }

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
