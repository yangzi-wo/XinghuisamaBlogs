import { Env, jsonResponse } from "../../_shared/auth";
import {
  MAX_MULTIPART_FILE_BYTES,
  MULTIPART_CHUNK_BYTES,
  buildR2Key,
  checkQuotaForUpload,
  parseScope,
  requireAdminWrite,
  sanitizeEntryName,
  sanitizePrefix,
  sanitizeRelativeKey,
} from "../../_shared/cloud";

/**
 * R2 原生分片上传接口（突破单次请求 100 MB 限制，支持最高 2 GB 单文件）
 * - POST /api/cloud/multipart?action=start     初始化分片会话（含 9.8 GB 配额硬熔断）
 * - POST /api/cloud/multipart?action=part      上传单个分片（原始二进制流）
 * - POST /api/cloud/multipart?action=complete  合并全部已上传分片
 * - POST /api/cloud/multipart?action=abort     异常时取消分片并清理碎片
 */
export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const auth = await requireAdminWrite(env, request);
  if ("error" in auth) return auth.error;

  const url = new URL(request.url);
  const action = url.searchParams.get("action") || "";

  if (action === "start") {
    let body: {
      scope?: string;
      prefix?: string;
      filename?: string;
      size?: number;
      contentType?: string;
    };
    try {
      body = (await request.json()) as typeof body;
    } catch {
      return jsonResponse({ error: "请求体不是有效的 JSON" }, 400);
    }

    const scope = parseScope(body.scope);
    const prefix = sanitizePrefix(body.prefix);
    const safeName = sanitizeEntryName(body.filename);
    const size = Number(body.size);

    if (prefix === null) return jsonResponse({ error: "目标目录路径不合法" }, 400);
    if (!safeName) return jsonResponse({ error: "文件名不合法" }, 400);
    if (!Number.isFinite(size) || size <= 0) {
      return jsonResponse({ error: "文件大小不合法" }, 400);
    }
    if (size > MAX_MULTIPART_FILE_BYTES) {
      return jsonResponse({ error: "分片上传单个文件最大支持 2 GB" }, 413);
    }

    const relativeKey = `${prefix}${safeName}`;
    const r2Key = buildR2Key(scope, relativeKey);

    // 9.8 GB 安全阈值硬熔断校验
    const quotaCheck = await checkQuotaForUpload(env.CLOUD_BUCKET!, r2Key, size);
    if (!quotaCheck.ok) {
      return quotaCheck.response;
    }

    const contentType = body.contentType || "application/octet-stream";
    const upload = await env.CLOUD_BUCKET!.createMultipartUpload(r2Key, {
      httpMetadata: { contentType },
    });

    return jsonResponse({
      ok: true,
      uploadId: upload.uploadId,
      scope,
      key: relativeKey,
      chunkSize: MULTIPART_CHUNK_BYTES,
    });
  }

  if (action === "part") {
    const scope = parseScope(url.searchParams.get("scope"));
    const relKey = sanitizeRelativeKey(url.searchParams.get("key"));
    const uploadId = url.searchParams.get("uploadId") || "";
    const partNumber = Number(url.searchParams.get("partNumber"));

    if (!relKey || !uploadId || !Number.isInteger(partNumber) || partNumber < 1 || partNumber > 10000) {
      return jsonResponse({ error: "分片参数不合法" }, 400);
    }
    if (!request.body) {
      return jsonResponse({ error: "缺少分片数据体" }, 400);
    }

    const r2Key = buildR2Key(scope, relKey);
    const upload = env.CLOUD_BUCKET!.resumeMultipartUpload(r2Key, uploadId);
    const uploadedPart = await upload.uploadPart(partNumber, request.body);

    return jsonResponse({
      ok: true,
      partNumber: uploadedPart.partNumber,
      etag: uploadedPart.etag,
    });
  }

  if (action === "complete") {
    let body: {
      scope?: string;
      key?: string;
      uploadId?: string;
      parts?: Array<{ partNumber: number; etag: string }>;
    };
    try {
      body = (await request.json()) as typeof body;
    } catch {
      return jsonResponse({ error: "请求体不是有效的 JSON" }, 400);
    }

    const scope = parseScope(body.scope);
    const relKey = sanitizeRelativeKey(body.key);
    const uploadId = body.uploadId || "";
    const parts = Array.isArray(body.parts) ? body.parts : [];

    if (!relKey || !uploadId || parts.length === 0) {
      return jsonResponse({ error: "合并分片参数不完整" }, 400);
    }

    const r2Key = buildR2Key(scope, relKey);
    const upload = env.CLOUD_BUCKET!.resumeMultipartUpload(r2Key, uploadId);
    await upload.complete(parts);

    return jsonResponse({ ok: true, scope, key: relKey });
  }

  if (action === "abort") {
    let body: { scope?: string; key?: string; uploadId?: string };
    try {
      body = (await request.json()) as typeof body;
    } catch {
      return jsonResponse({ error: "请求体不是有效的 JSON" }, 400);
    }

    const scope = parseScope(body.scope);
    const relKey = sanitizeRelativeKey(body.key);
    const uploadId = body.uploadId || "";
    if (!relKey || !uploadId) {
      return jsonResponse({ error: "取消分片参数不完整" }, 400);
    }

    const r2Key = buildR2Key(scope, relKey);
    const upload = env.CLOUD_BUCKET!.resumeMultipartUpload(r2Key, uploadId);
    await upload.abort();

    return jsonResponse({ ok: true });
  }

  return jsonResponse({ error: "未知的分片操作类型" }, 400);
};
