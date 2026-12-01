"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ChevronRight,
  Cloud,
  Download,
  ExternalLink,
  File,
  FileArchive,
  FileAudio,
  FileCode2,
  FileImage,
  FileText,
  FileVideo,
  Folder,
  FolderPlus,
  Globe,
  HardDrive,
  Lock,
  RefreshCw,
  Trash2,
  Upload,
  X,
} from "lucide-react";

type CloudScope = "public" | "private";

interface CloudFolder {
  name: string;
  prefix: string;
}

interface CloudFile {
  key: string;
  name: string;
  size: number;
  uploaded: string;
  contentType: string;
}

interface BucketQuota {
  usedBytes: number;
  limitBytes: number;
  displayLimitBytes: number;
  remainingBytes: number;
  objectCount: number;
}

interface ListResponse {
  r2_configured?: boolean;
  scope: CloudScope;
  prefix: string;
  is_admin: boolean;
  folders: CloudFolder[];
  files: CloudFile[];
  quota?: BucketQuota | null;
  error?: string;
}

const SINGLE_UPLOAD_LIMIT = 50 * 1024 * 1024; // 50 MB 以上自动切分片上传
const MAX_SINGLE_FILE_BYTES = 2_000_000_000; // 单文件最大 2 GB
const DEFAULT_CHUNK_BYTES = 10 * 1024 * 1024; // 每片 10 MiB

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "0 B";
  if (bytes < 1000) return `${bytes} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let value = bytes / 1000;
  let unitIndex = 0;
  while (value >= 1000 && unitIndex < units.length - 1) {
    value /= 1000;
    unitIndex++;
  }
  return `${value >= 100 ? value.toFixed(0) : value.toFixed(2)} ${units[unitIndex]}`;
}

function formatTime(iso: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function getFileIcon(name: string, contentType: string) {
  const lower = name.toLowerCase();
  if (contentType.startsWith("image/") || /\.(png|jpe?g|gif|webp|svg|bmp|ico|avif)$/.test(lower)) {
    return <FileImage size={18} className="text-pink-500 shrink-0" />;
  }
  if (contentType.startsWith("video/") || /\.(mp4|webm|mkv|mov|avi)$/.test(lower)) {
    return <FileVideo size={18} className="text-purple-500 shrink-0" />;
  }
  if (contentType.startsWith("audio/") || /\.(mp3|wav|ogg|flac|m4a|aac)$/.test(lower)) {
    return <FileAudio size={18} className="text-amber-500 shrink-0" />;
  }
  if (/\.(zip|rar|7z|tar|gz|bz2|xz)$/.test(lower)) {
    return <FileArchive size={18} className="text-orange-500 shrink-0" />;
  }
  if (/\.(ts|tsx|js|jsx|py|c|cpp|h|java|go|rs|sh|bat|ps1|json|yaml|yml|toml|html|css|sql)$/.test(lower)) {
    return <FileCode2 size={18} className="text-emerald-500 shrink-0" />;
  }
  if (contentType.includes("pdf") || contentType.startsWith("text/") || /\.(pdf|md|txt|doc|docx|xls|xlsx|ppt|pptx|csv)$/.test(lower)) {
    return <FileText size={18} className="text-sky-500 shrink-0" />;
  }
  return <File size={18} className="text-slate-400 shrink-0" />;
}

/**
 * 使用 XMLHttpRequest 执行单次表单上传，以便获得精确的实时上传进度百分比
 */
function uploadSingleWithProgress(
  fd: FormData,
  onProgress: (loaded: number, total: number) => void
): Promise<{ ok: boolean; status: number; error?: string }> {
  return new Promise((resolve) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/cloud/upload", true);
    xhr.withCredentials = true;

    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable) {
        onProgress(ev.loaded, ev.total);
      }
    };

    xhr.onload = () => {
      try {
        const data = JSON.parse(xhr.responseText || "{}") as { ok?: boolean; error?: string };
        resolve({
          ok: xhr.status >= 200 && xhr.status < 300 && Boolean(data.ok),
          status: xhr.status,
          error: data.error,
        });
      } catch {
        resolve({
          ok: xhr.status >= 200 && xhr.status < 300,
          status: xhr.status,
          error: `HTTP ${xhr.status}`,
        });
      }
    };

    xhr.onerror = () => {
      resolve({ ok: false, status: 0, error: "网络连接中断" });
    };

    xhr.send(fd);
  });
}

/**
 * 大文件 R2 原生分片上传（每片 10 MiB），自动追踪总进度并在异常时清理服务端碎片
 */
async function uploadMultipartWithProgress(
  file: File,
  scope: CloudScope,
  prefix: string,
  onProgress: (percent: number, detail: string) => void
): Promise<{ ok: boolean; error?: string }> {
  const startRes = await fetch("/api/cloud/multipart?action=start", {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      scope,
      prefix,
      filename: file.name,
      size: file.size,
      contentType: file.type || "application/octet-stream",
    }),
  });

  const startData = (await startRes.json()) as {
    ok?: boolean;
    uploadId?: string;
    key?: string;
    chunkSize?: number;
    error?: string;
  };
  if (!startRes.ok || !startData.ok || !startData.uploadId || !startData.key) {
    return { ok: false, error: startData.error || `初始化分片失败 (HTTP ${startRes.status})` };
  }

  const { uploadId, key } = startData;
  const chunkSize = startData.chunkSize || DEFAULT_CHUNK_BYTES;
  const totalParts = Math.ceil(file.size / chunkSize);
  const uploadedParts: Array<{ partNumber: number; etag: string }> = [];

  try {
    for (let partNumber = 1; partNumber <= totalParts; partNumber++) {
      const start = (partNumber - 1) * chunkSize;
      const end = Math.min(file.size, start + chunkSize);
      const chunk = file.slice(start, end);

      const baseLoaded = start;
      onProgress(
        Math.round((baseLoaded / file.size) * 100),
        `分片上传 ${partNumber}/${totalParts}（${formatBytes(baseLoaded)} / ${formatBytes(file.size)}）`
      );

      const qs = new URLSearchParams({
        action: "part",
        scope,
        key,
        uploadId,
        partNumber: String(partNumber),
      });

      const partResult = await new Promise<{ ok: boolean; etag?: string; error?: string }>((resolve) => {
        const xhr = new XMLHttpRequest();
        xhr.open("POST", `/api/cloud/multipart?${qs.toString()}`, true);
        xhr.withCredentials = true;
        xhr.setRequestHeader("Content-Type", "application/octet-stream");

        xhr.upload.onprogress = (ev) => {
          if (ev.lengthComputable) {
            const currentTotal = Math.min(file.size, baseLoaded + ev.loaded);
            onProgress(
              Math.round((currentTotal / file.size) * 100),
              `分片上传 ${partNumber}/${totalParts}（${formatBytes(currentTotal)} / ${formatBytes(file.size)}）`
            );
          }
        };

        xhr.onload = () => {
          try {
            const data = JSON.parse(xhr.responseText || "{}") as { ok?: boolean; etag?: string; error?: string };
            if (xhr.status >= 200 && xhr.status < 300 && data.ok && data.etag) {
              resolve({ ok: true, etag: data.etag });
            } else {
              resolve({ ok: false, error: data.error || `分片 ${partNumber} 上传失败 (HTTP ${xhr.status})` });
            }
          } catch {
            resolve({ ok: false, error: `分片 ${partNumber} 响应异常 (HTTP ${xhr.status})` });
          }
        };

        xhr.onerror = () => resolve({ ok: false, error: `分片 ${partNumber} 网络中断` });
        xhr.send(chunk);
      });

      if (!partResult.ok || !partResult.etag) {
        throw new Error(partResult.error || `分片 ${partNumber} 上传失败`);
      }

      uploadedParts.push({ partNumber, etag: partResult.etag });
    }

    onProgress(99, "正在合并云端分片...");
    const completeRes = await fetch("/api/cloud/multipart?action=complete", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ scope, key, uploadId, parts: uploadedParts }),
    });
    const completeData = (await completeRes.json()) as { ok?: boolean; error?: string };
    if (!completeRes.ok || !completeData.ok) {
      throw new Error(completeData.error || `合并分片失败 (HTTP ${completeRes.status})`);
    }

    onProgress(100, "上传完成");
    return { ok: true };
  } catch (err) {
    // 异常自动清理未完成分片，避免占用 R2 免费存储额度
    fetch("/api/cloud/multipart?action=abort", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ scope, key, uploadId }),
    }).catch(() => {});

    return { ok: false, error: err instanceof Error ? err.message : "分片上传失败" };
  }
}

export default function CloudDrive() {
  const [scope, setScope] = useState<CloudScope>("public");
  const [prefix, setPrefix] = useState<string>("");
  const [folders, setFolders] = useState<CloudFolder[]>([]);
  const [files, setFiles] = useState<CloudFile[]>([]);
  const [quota, setQuota] = useState<BucketQuota | null>(null);
  const [isAdmin, setIsAdmin] = useState<boolean>(false);
  const [r2Configured, setR2Configured] = useState<boolean>(true);
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string>("");
  const [noticeMsg, setNoticeMsg] = useState<string>("");

  const [showNewFolder, setShowNewFolder] = useState<boolean>(false);
  const [newFolderName, setNewFolderName] = useState<string>("");
  const [creatingFolder, setCreatingFolder] = useState<boolean>(false);
  const [uploading, setUploading] = useState<boolean>(false);
  const [uploadStatus, setUploadStatus] = useState<string>("");
  const [uploadPercent, setUploadPercent] = useState<number>(0);
  const [deletingKey, setDeletingKey] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const loadDirectory = useCallback(async (targetScope: CloudScope, targetPrefix: string) => {
    setLoading(true);
    setErrorMsg("");
    try {
      const qs = new URLSearchParams({ scope: targetScope, prefix: targetPrefix });
      const res = await fetch(`/api/cloud/list?${qs.toString()}`, {
        credentials: "include",
        cache: "no-store",
      });
      if (!res.ok) {
        let message = `加载目录失败 (HTTP ${res.status})`;
        try {
          const data = (await res.json()) as { error?: string };
          if (data?.error) message = data.error;
        } catch {
          if (res.status === 404) {
            setR2Configured(false);
            setFolders([]);
            setFiles([]);
            setQuota(null);
            setLoading(false);
            return;
          }
        }
        setErrorMsg(message);
        setFolders([]);
        setFiles([]);
        setLoading(false);
        return;
      }

      const data = (await res.json()) as ListResponse;
      setR2Configured(data.r2_configured !== false);
      setIsAdmin(Boolean(data.is_admin));
      setFolders(Array.isArray(data.folders) ? data.folders : []);
      setFiles(Array.isArray(data.files) ? data.files : []);
      setQuota(data.quota || null);
    } catch {
      setErrorMsg("网络请求异常，暂时无法连接云盘服务");
      setFolders([]);
      setFiles([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDirectory(scope, prefix);
  }, [scope, prefix, loadDirectory]);

  const handleSwitchScope = (nextScope: CloudScope) => {
    if (nextScope === scope) return;
    setScope(nextScope);
    setPrefix("");
    setShowNewFolder(false);
    setNoticeMsg("");
  };

  const breadcrumbs = prefix
    ? prefix
        .replace(/\/$/, "")
        .split("/")
        .filter(Boolean)
    : [];

  const handleNavigateParent = () => {
    if (breadcrumbs.length === 0) return;
    const parentSegments = breadcrumbs.slice(0, -1);
    setPrefix(parentSegments.length > 0 ? `${parentSegments.join("/")}/` : "");
  };

  const isQuotaFull = Boolean(quota && quota.usedBytes >= quota.limitBytes);
  const usagePercent = quota
    ? Math.min(100, (quota.usedBytes / quota.displayLimitBytes) * 100)
    : 0;
  const barColor =
    isQuotaFull || usagePercent >= 92
      ? "bg-rose-500"
      : usagePercent >= 75
      ? "bg-amber-500"
      : "bg-gradient-to-r from-indigo-500 to-sky-500";

  const handleCreateFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newFolderName.trim();
    if (!trimmed) return;
    setCreatingFolder(true);
    setErrorMsg("");
    setNoticeMsg("");
    try {
      const res = await fetch("/api/cloud/folder", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scope, prefix, name: trimmed }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setErrorMsg(data.error || "新建文件夹失败");
      } else {
        setNewFolderName("");
        setShowNewFolder(false);
        setNoticeMsg(`已创建文件夹「${trimmed}」`);
        await loadDirectory(scope, prefix);
      }
    } catch {
      setErrorMsg("新建文件夹时发生网络错误");
    } finally {
      setCreatingFolder(false);
    }
  };

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files;
    if (!selected || selected.length === 0) return;
    const fileList = Array.from(selected);
    e.target.value = "";

    setErrorMsg("");
    setNoticeMsg("");

    // 前端预校验：单文件上限 2 GB + 总空间不超 9.8 GB 安全阈值
    const totalIncoming = fileList.reduce((sum, f) => sum + f.size, 0);
    const oversized = fileList.find((f) => f.size > MAX_SINGLE_FILE_BYTES);
    if (oversized) {
      setErrorMsg(`「${oversized.name}」超过单文件 2 GB 上限，请拆分后再上传。`);
      return;
    }
    if (quota && quota.usedBytes + totalIncoming > quota.limitBytes) {
      setErrorMsg(
        `空间不足：待上传共 ${formatBytes(totalIncoming)}，当前安全剩余 ${formatBytes(quota.remainingBytes)}（已启用 9.8 GB 防超额阈值），请先删除旧文件。`
      );
      return;
    }

    setUploading(true);
    setUploadPercent(0);

    let successCount = 0;
    for (let i = 0; i < fileList.length; i++) {
      const file = fileList[i];
      const tag = `(${i + 1}/${fileList.length}) ${file.name}`;
      setUploadPercent(0);
      setUploadStatus(`准备上传 ${tag}`);

      if (file.size > SINGLE_UPLOAD_LIMIT) {
        const res = await uploadMultipartWithProgress(file, scope, prefix, (pct, detail) => {
          setUploadPercent(pct);
          setUploadStatus(`${tag} · ${detail}`);
        });
        if (!res.ok) {
          setErrorMsg(`「${file.name}」上传失败：${res.error || "未知错误"}`);
          break;
        }
        successCount++;
      } else {
        const fd = new FormData();
        fd.append("scope", scope);
        fd.append("prefix", prefix);
        fd.append("file", file);

        const res = await uploadSingleWithProgress(fd, (loaded, total) => {
          const pct = total > 0 ? Math.round((loaded / total) * 100) : 0;
          setUploadPercent(pct);
          setUploadStatus(`正在上传 ${tag}（${pct}%）`);
        });
        if (!res.ok) {
          setErrorMsg(`「${file.name}」上传失败：${res.error || `HTTP ${res.status}`}`);
          break;
        }
        successCount++;
      }
    }

    setUploading(false);
    setUploadStatus("");
    setUploadPercent(0);
    if (successCount > 0) {
      setNoticeMsg(`成功上传 ${successCount} 个文件`);
      await loadDirectory(scope, prefix);
    }
  };

  const handleDelete = async (targetKey: string, displayName: string, isFolder: boolean) => {
    const confirmText = isFolder
      ? `确定要删除文件夹「${displayName}」及其内部的全部文件吗？此操作不可撤销。`
      : `确定要永久删除文件「${displayName}」吗？`;
    if (!window.confirm(confirmText)) return;

    setDeletingKey(targetKey);
    setErrorMsg("");
    setNoticeMsg("");
    try {
      const res = await fetch("/api/cloud/delete", {
        method: "DELETE",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scope, key: targetKey, isFolder }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setErrorMsg(data.error || "删除失败");
      } else {
        setNoticeMsg(`已删除「${displayName}」`);
        await loadDirectory(scope, prefix);
      }
    } catch {
      setErrorMsg("删除时发生网络错误");
    } finally {
      setDeletingKey(null);
    }
  };

  const buildFileUrl = (key: string, download: boolean) => {
    const qs = new URLSearchParams({ scope, key });
    if (download) qs.set("download", "1");
    return `/api/cloud/file?${qs.toString()}`;
  };

  return (
    <div className="space-y-5">
      {/* 顶部空间切换 + 容量监控 + 工具栏 */}
      <div className="p-4 sm:p-5 rounded-3xl bg-slate-50/70 dark:bg-slate-900/40 border border-slate-200/60 dark:border-white/10 shadow-inner space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-indigo-500/15 dark:bg-indigo-500/20 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
              <Cloud size={20} />
            </div>
            <div>
              <h3 className="text-base sm:text-lg font-black text-slate-800 dark:text-white flex items-center gap-2">
                站长的小云盘
                <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-indigo-500/10 text-indigo-600 dark:text-indigo-300">
                  Cloudflare R2
                </span>
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {isAdmin
                  ? "已验证站长身份 · 支持大文件分片上传（单文件最高 2 GB）与私密目录"
                  : "公开目录支持自由浏览与下载 · 上传与私密目录仅站长登录可见"}
              </p>
            </div>
          </div>

          {/* 公开 / 私密 切换胶囊 */}
          <div className="flex items-center gap-1.5 bg-white/70 dark:bg-slate-800/70 p-1 rounded-2xl border border-slate-200/60 dark:border-white/10 self-start sm:self-auto">
            <button
              type="button"
              onClick={() => handleSwitchScope("public")}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                scope === "public"
                  ? "bg-indigo-500 text-white shadow-sm"
                  : "text-slate-600 dark:text-slate-300 hover:text-indigo-500"
              }`}
            >
              <Globe size={14} />
              公开目录
            </button>
            <button
              type="button"
              onClick={() => handleSwitchScope("private")}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                scope === "private"
                  ? "bg-amber-500 text-white shadow-sm"
                  : "text-slate-600 dark:text-slate-300 hover:text-amber-500"
              }`}
            >
              <Lock size={14} />
              私密目录
            </button>
          </div>
        </div>

        {/* 空间占用可视化进度条（仅站长登录可见，防超 10 GB 免费额度） */}
        {isAdmin && r2Configured && quota && (
          <div className="p-3 sm:p-3.5 rounded-2xl bg-white/70 dark:bg-slate-800/50 border border-slate-200/60 dark:border-white/10 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold">
              <span className="text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                <HardDrive size={14} className="text-indigo-500" />
                空间占用：{formatBytes(quota.usedBytes)} / {formatBytes(quota.displayLimitBytes)}
                <span className="text-[11px] font-semibold text-slate-400">
                  （{usagePercent.toFixed(1)}%）
                </span>
              </span>
              <span className={isQuotaFull ? "text-rose-600 dark:text-rose-400" : "text-slate-500 dark:text-slate-400"}>
                {isQuotaFull
                  ? "已达 9.8 GB 安全阈值 · 禁止继续上传"
                  : `安全可用剩余 ${formatBytes(quota.remainingBytes)}（9.8 GB 硬熔断保护）`}
              </span>
            </div>
            <div className="w-full h-2 rounded-full bg-slate-200/80 dark:bg-slate-700/70 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-500 ${barColor}`}
                style={{ width: `${Math.max(usagePercent, quota.usedBytes > 0 ? 1.5 : 0)}%` }}
              />
            </div>
            {isQuotaFull && (
              <div className="flex items-center gap-1.5 text-[11px] font-bold text-rose-600 dark:text-rose-400 pt-0.5">
                <AlertTriangle size={13} className="shrink-0" />
                已触发免费额度保护阈值（9.8 GB / 10 GB），请先删除旧文件释放空间后再上传。
              </div>
            )}
          </div>
        )}

        {/* 面包屑导航 + 操作按钮栏 */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pt-3 border-t border-slate-200/60 dark:border-white/10">
          <div className="flex items-center flex-wrap gap-1 text-xs sm:text-sm font-bold text-slate-600 dark:text-slate-300">
            <button
              type="button"
              onClick={() => setPrefix("")}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg transition-colors ${
                breadcrumbs.length === 0
                  ? "bg-indigo-500/15 text-indigo-600 dark:text-indigo-300"
                  : "hover:bg-slate-200/60 dark:hover:bg-slate-800"
              }`}
            >
              <HardDrive size={14} />
              {scope === "public" ? "公开根目录" : "私密根目录"}
            </button>

            {breadcrumbs.map((seg, idx) => {
              const target = `${breadcrumbs.slice(0, idx + 1).join("/")}/`;
              const isLast = idx === breadcrumbs.length - 1;
              return (
                <div key={target} className="inline-flex items-center gap-1">
                  <ChevronRight size={14} className="text-slate-400" />
                  <button
                    type="button"
                    onClick={() => setPrefix(target)}
                    className={`px-2.5 py-1 rounded-lg transition-colors max-w-[160px] truncate ${
                      isLast
                        ? "bg-indigo-500/15 text-indigo-600 dark:text-indigo-300"
                        : "hover:bg-slate-200/60 dark:hover:bg-slate-800"
                    }`}
                  >
                    {seg}
                  </button>
                </div>
              );
            })}
          </div>

          <div className="flex items-center flex-wrap gap-2">
            {breadcrumbs.length > 0 && (
              <button
                type="button"
                onClick={handleNavigateParent}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-white/80 dark:bg-slate-800/80 border border-slate-200/70 dark:border-white/10 text-slate-700 dark:text-slate-200 hover:border-indigo-400 transition-colors"
              >
                <ArrowLeft size={14} />
                返回上级
              </button>
            )}

            <button
              type="button"
              onClick={() => loadDirectory(scope, prefix)}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-white/80 dark:bg-slate-800/80 border border-slate-200/70 dark:border-white/10 text-slate-700 dark:text-slate-200 hover:border-indigo-400 transition-colors disabled:opacity-50"
            >
              <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
              刷新
            </button>

            {isAdmin && r2Configured && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setShowNewFolder((v) => !v);
                    setErrorMsg("");
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-indigo-500/15 hover:bg-indigo-500/25 text-indigo-600 dark:text-indigo-300 transition-colors"
                >
                  <FolderPlus size={14} />
                  新建文件夹
                </button>

                <button
                  type="button"
                  disabled={uploading || isQuotaFull}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-bold bg-indigo-500 hover:bg-indigo-600 text-white shadow-sm transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                  title={isQuotaFull ? "已超过 9.8 GB 安全阈值，禁止继续上传" : "支持最高 2 GB 单文件自动分片上传"}
                >
                  <Upload size={14} />
                  {isQuotaFull ? "空间已满" : uploading ? `上传中 ${uploadPercent}%` : "上传文件"}
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  className="hidden"
                  onChange={handleFileSelected}
                />
              </>
            )}
          </div>
        </div>

        {/* 新建文件夹表单 */}
        {showNewFolder && isAdmin && (
          <form onSubmit={handleCreateFolder} className="flex items-center gap-2 pt-2">
            <input
              type="text"
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              placeholder="输入新文件夹名称（如：学习笔记、工具包）"
              maxLength={100}
              autoFocus
              className="flex-1 px-3.5 py-2 rounded-xl text-xs sm:text-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-white/10 text-slate-800 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
            />
            <button
              type="submit"
              disabled={creatingFolder || !newFolderName.trim()}
              className="px-4 py-2 rounded-xl text-xs font-bold bg-indigo-500 hover:bg-indigo-600 text-white disabled:opacity-50 transition-colors"
            >
              {creatingFolder ? "创建中..." : "确认创建"}
            </button>
            <button
              type="button"
              onClick={() => {
                setShowNewFolder(false);
                setNewFolderName("");
              }}
              className="p-2 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              aria-label="取消"
            >
              <X size={16} />
            </button>
          </form>
        )}

        {/* 实时上传进度条 */}
        {uploading && uploadStatus && (
          <div className="p-3 rounded-2xl bg-indigo-500/10 border border-indigo-500/20 space-y-2">
            <div className="flex items-center justify-between text-xs font-bold text-indigo-700 dark:text-indigo-300">
              <span className="truncate pr-2">{uploadStatus}</span>
              <span className="shrink-0">{uploadPercent}%</span>
            </div>
            <div className="w-full h-1.5 rounded-full bg-indigo-200/70 dark:bg-slate-700 overflow-hidden">
              <div
                className="h-full rounded-full bg-indigo-500 transition-all duration-200"
                style={{ width: `${uploadPercent}%` }}
              />
            </div>
          </div>
        )}

        {noticeMsg && (
          <div className="text-xs font-bold text-emerald-600 dark:text-emerald-300 bg-emerald-500/10 px-3.5 py-2 rounded-xl">
            {noticeMsg}
          </div>
        )}
        {errorMsg && (
          <div className="text-xs font-bold text-rose-600 dark:text-rose-300 bg-rose-500/10 px-3.5 py-2 rounded-xl">
            {errorMsg}
          </div>
        )}
      </div>

      {/* 主体文件列表 */}
      {!r2Configured ? (
        <div className="py-12 px-6 text-center rounded-3xl bg-slate-50/50 dark:bg-slate-900/30 border border-dashed border-slate-300/70 dark:border-white/10">
          <Cloud size={36} className="mx-auto text-slate-400 mb-3" />
          <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
            当前为本地预览环境，Cloudflare R2 云盘接口仅在线上站点生效
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            部署至 Cloudflare Pages 后即可直接管理公开与私密文件。
          </p>
        </div>
      ) : loading ? (
        <div className="py-14 text-center text-sm font-bold text-slate-500 dark:text-slate-400 animate-pulse">
          正在读取云盘目录...
        </div>
      ) : folders.length === 0 && files.length === 0 && !errorMsg ? (
        <div className="py-14 px-6 text-center rounded-3xl bg-slate-50/50 dark:bg-slate-900/30 border border-dashed border-slate-300/70 dark:border-white/10">
          <Folder size={36} className="mx-auto text-slate-300 dark:text-slate-600 mb-3" />
          <p className="text-sm font-bold text-slate-600 dark:text-slate-300">
            当前目录还是空的
          </p>
          <p className="text-xs text-slate-400 mt-1">
            {isAdmin ? "点击上方「新建文件夹」或「上传文件」即可开始存放资源。" : "站长暂时还没有在这里上传公开文件哦。"}
          </p>
        </div>
      ) : (
        <div className="rounded-3xl bg-white/60 dark:bg-slate-900/35 border border-slate-200/60 dark:border-white/10 overflow-hidden divide-y divide-slate-200/50 dark:divide-white/5">
          {folders.map((folder) => (
            <div
              key={folder.prefix}
              className="flex items-center justify-between gap-3 px-4 sm:px-5 py-3.5 hover:bg-indigo-50/60 dark:hover:bg-indigo-500/10 transition-colors group"
            >
              <button
                type="button"
                onClick={() => setPrefix(folder.prefix)}
                className="flex items-center gap-3 min-w-0 flex-1 text-left"
              >
                <Folder size={20} className="text-amber-500 fill-amber-400/30 shrink-0" />
                <span className="text-sm font-bold text-slate-800 dark:text-slate-100 truncate group-hover:text-indigo-600 dark:group-hover:text-indigo-300 transition-colors">
                  {folder.name}
                </span>
              </button>
              <div className="flex items-center gap-2 shrink-0">
                <span className="text-[11px] font-semibold text-slate-400 hidden sm:inline">文件夹</span>
                {isAdmin && (
                  <button
                    type="button"
                    disabled={deletingKey === folder.prefix}
                    onClick={() => handleDelete(folder.prefix, folder.name, true)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 transition-colors disabled:opacity-40"
                    title="删除文件夹"
                  >
                    <Trash2 size={15} />
                  </button>
                )}
              </div>
            </div>
          ))}

          {files.map((file) => (
            <div
              key={file.key}
              className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 px-4 sm:px-5 py-3.5 hover:bg-slate-50/80 dark:hover:bg-white/5 transition-colors"
            >
              <div className="flex items-center gap-3 min-w-0 flex-1">
                {getFileIcon(file.name, file.contentType)}
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold text-slate-800 dark:text-slate-100 truncate" title={file.name}>
                    {file.name}
                  </p>
                  <p className="text-[11px] text-slate-400 flex items-center gap-2 mt-0.5">
                    <span>{formatBytes(file.size)}</span>
                    {file.uploaded && (
                      <>
                        <span>·</span>
                        <span>{formatTime(file.uploaded)}</span>
                      </>
                    )}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-auto">
                <a
                  href={buildFileUrl(file.key, false)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:text-indigo-600 dark:hover:text-indigo-300 transition-colors"
                  title="新窗口打开预览"
                >
                  <ExternalLink size={13} />
                  打开
                </a>
                <a
                  href={buildFileUrl(file.key, true)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-bold bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 hover:bg-indigo-500 hover:text-white transition-colors"
                  title="下载文件"
                >
                  <Download size={13} />
                  下载
                </a>
                {isAdmin && (
                  <button
                    type="button"
                    disabled={deletingKey === file.key}
                    onClick={() => handleDelete(file.key, file.name, false)}
                    className="p-1.5 rounded-xl text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 transition-colors disabled:opacity-40"
                    title="删除文件"
                  >
                    <Trash2 size={15} />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
