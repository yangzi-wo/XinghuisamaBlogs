"use client";

import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import {
  ArrowUp,
  Ban,
  Check,
  CloudDownload,
  ExternalLink,
  Eye,
  EyeOff,
  Lock,
  Plus,
  RefreshCw,
  Save,
  ShieldAlert,
  Sparkles,
  Trash2,
  Unlock,
  X,
} from "lucide-react";
import fallbackGallery from "../../data/dailyPixiv.json";
import fallbackConfig from "../../data/pixivConfig.json";
import type { PixivIllustItem } from "../DailyPixivGallery";

interface PixivConfig {
  enabled: boolean;
  totalLimit: number;
  r18Count: number;
  preferredTime?: string;
  intervalSeconds?: number;
  blockedArtists: string[];
  blockedTags: string[];
  preferredTags: string[];
}

const pad = (n: number) => String(n).padStart(2, "0");
const TIME_PRESETS = ["00:00", "06:00", "08:00", "12:00", "18:00", "21:00"];

export default function PixivSection({
  showToast,
}: {
  showToast: (msg: string, type?: "success" | "error" | "info" | "warning") => void;
}) {
  const [config, setConfig] = useState<PixivConfig>({
    enabled: fallbackConfig?.enabled ?? true,
    totalLimit: fallbackConfig?.totalLimit ?? 20,
    r18Count: fallbackConfig?.r18Count ?? 4,
    preferredTime: (fallbackConfig as any)?.preferredTime || "00:00",
    intervalSeconds: (fallbackConfig as any)?.intervalSeconds ?? 6,
    blockedArtists: Array.isArray(fallbackConfig?.blockedArtists) ? fallbackConfig.blockedArtists : [],
    blockedTags: Array.isArray(fallbackConfig?.blockedTags) ? fallbackConfig.blockedTags : [],
    preferredTags: Array.isArray(fallbackConfig?.preferredTags) ? fallbackConfig.preferredTags : [],
  });

  const [gallery, setGallery] = useState<{
    updatedAt: string;
    rankingDate: string;
    count: number;
    historyIds?: string[];
    items: PixivIllustItem[];
  }>({
    updatedAt: fallbackGallery?.updatedAt || "",
    rankingDate: fallbackGallery?.rankingDate || "",
    count: Array.isArray(fallbackGallery?.items) ? fallbackGallery.items.length : 0,
    historyIds: Array.isArray((fallbackGallery as any)?.historyIds) ? (fallbackGallery as any).historyIds : [],
    items: Array.isArray(fallbackGallery?.items) ? (fallbackGallery.items as PixivIllustItem[]) : [],
  });

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [syncingRemote, setSyncingRemote] = useState(false);
  const [addingPid, setAddingPid] = useState(false);

  const [pidInput, setPidInput] = useState("");
  const [newBlockedArtist, setNewBlockedArtist] = useState("");
  const [newBlockedTag, setNewBlockedTag] = useState("");
  const [newPreferredTag, setNewPreferredTag] = useState("");
  const [previewUnblurIds, setPreviewUnblurIds] = useState<string[]>([]);
  const [brokenIds, setBrokenIds] = useState<string[]>([]);
  const [keptIds, setKeptIds] = useState<string[]>([]);

  const toggleKeepItem = (id: string) => {
    setKeptIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const getApiPort = async (): Promise<number> => {
    const res = await fetch(`/backend_config.json?t=${Date.now()}`);
    const data = await res.json();
    return Number(data.api_port);
  };

  const loadState = async () => {
    try {
      let data: any = null;
      try {
        const localRes = await fetch("/api/pixiv-local", { cache: "no-store" });
        if (localRes.ok) data = await localRes.json();
      } catch {
        // fallback to python backend
      }
      if (!data || !data.success) {
        const port = await getApiPort();
        const res = await fetch(`http://127.0.0.1:${port}/api/pixiv/state`, { cache: "no-store" });
        data = await res.json();
      }
      if (data.success) {
        if (data.config) setConfig(data.config);
        if (data.gallery && Array.isArray(data.gallery.items)) setGallery(data.gallery);
      }
    } catch {
      // use static fallback
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadState();
  }, []);

  const handleSyncFromRemote = async () => {
    setSyncingRemote(true);
    try {
      showToast("☁️ 正在从云端同步今日最新自动轮换的美图列表...", "info");
      let data: any = null;
      try {
        const localRes = await fetch("/api/pixiv-local", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "sync-remote" }),
        });
        if (localRes.ok) data = await localRes.json();
      } catch {
        // fallback to python backend
      }
      if (!data || !data.success) {
        const port = await getApiPort();
        const res = await fetch(`http://127.0.0.1:${port}/api/pixiv/sync-remote`, {
          method: "POST",
        });
        data = await res.json();
      }
      if (data.success && data.gallery) {
        setGallery(data.gallery);
        setBrokenIds([]);
        setKeptIds([]);
        showToast(data.message || "✅ 已同步云端今日最新美图！", "success");
      } else {
        showToast(data.message || "拉取云端美图失败", "error");
      }
    } catch {
      showToast("无法连接到本地后端同步云端数据", "error");
    } finally {
      setSyncingRemote(false);
    }
  };

  const persist = async (
    nextCfg: PixivConfig,
    nextItems: PixivIllustItem[],
    toastMsg?: string,
    overrideHistoryIds?: string[]
  ) => {
    setSaving(true);
    const ranked = nextItems.map((it, idx) => ({ ...it, rank: idx + 1 }));
    const nextGallery = {
      ...gallery,
      count: ranked.length,
      items: ranked,
      ...(overrideHistoryIds !== undefined ? { historyIds: overrideHistoryIds } : {}),
    };
    setConfig(nextCfg);
    setGallery(nextGallery);

    try {
      let data: any = null;
      try {
        const localRes = await fetch("/api/pixiv-local", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "save", config: nextCfg, gallery: nextGallery }),
        });
        if (localRes.ok) data = await localRes.json();
      } catch {
        // fallback to python backend
      }
      if (!data || !data.success) {
        const port = await getApiPort();
        const res = await fetch(`http://127.0.0.1:${port}/api/pixiv/save`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ config: nextCfg, gallery: nextGallery }),
        });
        data = await res.json();
      }
      if (data.success) {
        showToast(toastMsg || data.message || "✅ 已保存每日美图配置与列表！", "success");
      } else {
        showToast(data.message || "保存失败", "error");
      }
    } catch {
      showToast("无法连接到本地后端，请确认管理器后台已运行", "error");
    } finally {
      setSaving(false);
    }
  };

  const handleRefreshFromPixiv = async () => {
    setRefreshing(true);
    try {
      const validKeptIds = gallery.items.map((x) => x.id).filter((id) => keptIds.includes(id));
      showToast(
        validKeptIds.length > 0
          ? `🚀 正在保留已锁定的 ${validKeptIds.length} 张美图，并从 Pixiv 重抓替换其余不满意作品...`
          : "🚀 正在按当前过滤规则从 Pixiv 重新抓取今日美图...",
        "info"
      );

      let data: any = null;
      try {
        await fetch("/api/pixiv-local", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "save", config }),
        });
        const localRes = await fetch("/api/pixiv-local", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "refresh", keepIds: validKeptIds }),
        });
        if (localRes.ok) data = await localRes.json();
      } catch {
        // fallback to python backend
      }

      if (!data || !data.success) {
        const port = await getApiPort();
        await fetch(`http://127.0.0.1:${port}/api/pixiv/save`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ config }),
        });
        const res = await fetch(`http://127.0.0.1:${port}/api/pixiv/refresh`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ keepIds: validKeptIds }),
        });
        data = await res.json();
      }

      if (data.success && data.gallery) {
        setGallery(data.gallery);
        setBrokenIds([]);
        showToast(data.message || "🎉 重新抓取成功！", "success");
      } else {
        showToast(data.message || "抓取失败", "error");
      }
    } catch {
      showToast("无法连接到本地后端执行抓取", "error");
    } finally {
      setRefreshing(false);
    }
  };

  const handleAddByPid = async () => {
    if (!pidInput.trim()) {
      showToast("请输入 Pixiv 作品 ID (PID) 或作品链接", "warning");
      return;
    }
    setAddingPid(true);
    try {
      // 优先走 Next.js 热更新路由 /api/pixiv-local（无需重启本地管理器即可解析包括 R-18 在内的任意作品），若不可用再回退 Python 端口
      let data: any = null;
      try {
        const localRes = await fetch("/api/pixiv-local", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ pid: pidInput.trim() }),
        });
        if (localRes.ok) {
          data = await localRes.json();
        }
      } catch {
        // fallback to python backend below
      }
      if (!data || !data.success) {
        const port = await getApiPort();
        const res = await fetch(`http://127.0.0.1:${port}/api/pixiv/fetch-pid`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ pid: pidInput.trim() }),
        });
        data = await res.json();
      }
      if (data.success && data.item) {
        const newItem: PixivIllustItem = data.item;
        const filtered = gallery.items.filter((x) => x.id !== newItem.id);
        const nextItems = [newItem, ...filtered];
        setPidInput("");
        await persist(config, nextItems, `🎉 已将《${newItem.title}》加入今日轮换首图！`);
      } else {
        showToast(data.message || "解析 PID 失败", "error");
      }
    } catch {
      showToast("无法连接到本地后端解析 PID", "error");
    } finally {
      setAddingPid(false);
    }
  };

  const handleMoveToTop = async (item: PixivIllustItem) => {
    const rest = gallery.items.filter((x) => x.id !== item.id);
    await persist(config, [item, ...rest], `📌 已将《${item.title}》设为第 1 张首图`);
  };

  const handleToggleSensitive = async (item: PixivIllustItem) => {
    const nextItems = gallery.items.map((x) =>
      x.id === item.id ? { ...x, isSensitive: !x.isSensitive } : x
    );
    await persist(
      config,
      nextItems,
      !item.isSensitive
        ? `🔞 已为《${item.title}》开启防剧透模糊提醒`
        : `👁️ 已解除《${item.title}》的默认防剧透模糊`
    );
  };

  const handleRemoveItem = async (item: PixivIllustItem) => {
    const nextItems = gallery.items.filter((x) => x.id !== item.id);
    await persist(config, nextItems, `🗑️ 已从当期轮换移除《${item.title}》`);
  };

  const handleBlockArtist = async (item: PixivIllustItem) => {
    if (!window.confirm(`确定屏蔽画师「${item.artist}」并从当前列表移除其作品吗？`)) return;
    const nextBlocked = Array.from(new Set([...config.blockedArtists, item.artist]));
    const nextCfg = { ...config, blockedArtists: nextBlocked };
    const nextItems = gallery.items.filter(
      (x) => x.artist.toLowerCase() !== item.artist.toLowerCase()
    );
    await persist(nextCfg, nextItems, `🚫 已屏蔽画师「${item.artist}」并移除其作品`);
  };

  const addChip = (
    field: "blockedArtists" | "blockedTags" | "preferredTags",
    val: string,
    clear: () => void
  ) => {
    const v = val.trim();
    if (!v) return;
    if (!config[field].includes(v)) {
      setConfig({ ...config, [field]: [...config[field], v] });
    }
    clear();
  };

  const removeChip = (field: "blockedArtists" | "blockedTags" | "preferredTags", val: string) => {
    setConfig({ ...config, [field]: config[field].filter((x) => x !== val) });
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -12 }}
      className="space-y-6"
    >
      {/* 1. 抓取规则与黑白名单面板 */}
      <div className="rounded-3xl border border-white/50 bg-white/50 p-6 shadow-xl backdrop-blur-xl dark:border-slate-800/60 dark:bg-slate-900/50">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-black text-slate-800 dark:text-white">
              <Sparkles size={18} className="text-indigo-500" />
              Pixiv 每日美图抓取与过滤规则
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              设置每日轮换张数、R-18 混入数量、屏蔽画师/标签与偏好主题，定时任务与本地重抓均自动遵守。
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={saving || refreshing || syncingRemote}
              onClick={handleSyncFromRemote}
              title="从 GitHub 同步今日云端定时任务已自动轮换好的最新一期美图，避免覆盖线上列表"
              className="inline-flex items-center gap-1.5 rounded-2xl border border-emerald-400/50 bg-emerald-500/15 px-4 py-2 text-xs font-black text-emerald-700 transition hover:bg-emerald-500/25 disabled:opacity-50 dark:text-emerald-300"
            >
              <CloudDownload size={14} className={syncingRemote ? "animate-bounce" : ""} />
              {syncingRemote ? "同步云端中..." : "刷新/拉取云端今日美图"}
            </button>
            <button
              type="button"
              disabled={saving || refreshing || syncingRemote}
              onClick={handleRefreshFromPixiv}
              className="inline-flex items-center gap-1.5 rounded-2xl border border-indigo-400/50 bg-indigo-500/15 px-4 py-2 text-xs font-black text-indigo-600 transition hover:bg-indigo-500/25 disabled:opacity-50 dark:text-indigo-300"
            >
              <RefreshCw size={14} className={refreshing ? "animate-spin" : ""} />
              {refreshing
                ? "正在抓取..."
                : keptIds.filter((id) => gallery.items.some((x) => x.id === id)).length > 0
                ? `保留已选 (${keptIds.filter((id) => gallery.items.some((x) => x.id === id)).length}) 并重抓其余`
                : "按规则立即重抓今日美图"}
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => persist(config, gallery.items)}
              className="inline-flex items-center gap-1.5 rounded-2xl bg-indigo-500 px-4 py-2 text-xs font-black text-white shadow-lg shadow-indigo-500/30 transition hover:bg-indigo-600 disabled:opacity-50"
            >
              <Save size={14} />
              {saving ? "保存中..." : "保存规则与列表"}
            </button>
          </div>
        </div>

        <div className="grid gap-5 sm:grid-cols-2">
          <div className="rounded-2xl border border-white/50 bg-white/60 p-4 dark:border-white/10 dark:bg-slate-800/60">
            <div className="mb-2 flex items-center justify-between">
              <label className="text-xs font-bold text-slate-700 dark:text-slate-200">
                每日轮换总张数
              </label>
              <span className="rounded-full bg-indigo-500/15 px-2.5 py-0.5 font-mono text-xs font-black text-indigo-600 dark:text-indigo-300">
                {config.totalLimit} 张
              </span>
            </div>
            <input
              type="range"
              min={5}
              max={30}
              value={config.totalLimit}
              onChange={(e) =>
                setConfig({
                  ...config,
                  totalLimit: Number(e.target.value),
                  r18Count: Math.min(config.r18Count, Number(e.target.value)),
                })
              }
              className="w-full accent-indigo-500"
            />
            <div className="mt-1 flex justify-between text-[10px] text-slate-400">
              <span>5 张</span>
              <span>推荐 20 张</span>
              <span>30 张</span>
            </div>
          </div>

          <div className="rounded-2xl border border-white/50 bg-white/60 p-4 dark:border-white/10 dark:bg-slate-800/60">
            <div className="mb-2 flex items-center justify-between">
              <label className="text-xs font-bold text-slate-700 dark:text-slate-200">
                R-18 精选混入张数（自动打上防剧透遮罩）
              </label>
              <span className="rounded-full bg-rose-500/15 px-2.5 py-0.5 font-mono text-xs font-black text-rose-600 dark:text-rose-300">
                {config.r18Count} 张
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={Math.min(12, config.totalLimit)}
              value={config.r18Count}
              onChange={(e) => setConfig({ ...config, r18Count: Number(e.target.value) })}
              className="w-full accent-rose-500"
            />
            <div className="mt-1 flex justify-between text-[10px] text-slate-400">
              <span>0 张（纯日榜）</span>
              <span>默认 4 张</span>
              <span>{Math.min(12, config.totalLimit)} 张</span>
            </div>
          </div>

          {/* 每日云端自动换图时间（北京时间） */}
          <div className="rounded-2xl border border-white/50 bg-white/60 p-4 dark:border-white/10 dark:bg-slate-800/60">
            <div className="mb-2 flex items-center justify-between">
              <label className="text-xs font-bold text-slate-700 dark:text-slate-200">
                ⏰ 每日自动换图时间（北京时间）
              </label>
              <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 font-mono text-xs font-black text-amber-700 dark:text-amber-300">
                每天 {config.preferredTime || "00:00"}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {TIME_PRESETS.map((t) => {
                const active = (config.preferredTime || "00:00") === t;
                return (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setConfig({ ...config, preferredTime: t })}
                    className={`rounded-xl px-2.5 py-1 font-mono text-[11px] font-bold transition ${
                      active
                        ? "bg-indigo-500 text-white shadow-sm shadow-indigo-500/30"
                        : "border border-slate-200/70 bg-white/70 text-slate-600 hover:border-indigo-300 hover:text-indigo-600 dark:border-white/10 dark:bg-slate-900/60 dark:text-slate-300"
                    }`}
                  >
                    {t}
                  </button>
                );
              })}
              <input
                type="time"
                value={config.preferredTime || "00:00"}
                onChange={(e) =>
                  setConfig({
                    ...config,
                    preferredTime: e.target.value || "00:00",
                  })
                }
                className="ml-auto rounded-xl border border-slate-200/80 bg-white/80 px-2.5 py-1 font-mono text-xs font-bold text-slate-700 outline-none focus:border-indigo-400 dark:border-white/10 dark:bg-slate-900/70 dark:text-slate-200"
              />
            </div>
            <p className="mt-1.5 text-[10px] text-slate-400">
              GitHub Actions 定时任务与边缘 API 将在此时间点后自动切换新一期插画
            </p>
          </div>

          {/* 首页画廊单张停留轮播秒数 */}
          <div className="rounded-2xl border border-white/50 bg-white/60 p-4 dark:border-white/10 dark:bg-slate-800/60">
            <div className="mb-2 flex items-center justify-between">
              <label className="text-xs font-bold text-slate-700 dark:text-slate-200">
                ⏱️ 首页画廊自动轮播间隔
              </label>
              <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 font-mono text-xs font-black text-emerald-700 dark:text-emerald-300">
                {config.intervalSeconds ?? 6} 秒 / 张
              </span>
            </div>
            <input
              type="range"
              min={3}
              max={20}
              value={config.intervalSeconds ?? 6}
              onChange={(e) =>
                setConfig({
                  ...config,
                  intervalSeconds: Number(e.target.value),
                })
              }
              className="w-full accent-emerald-500"
            />
            <div className="mt-1 flex justify-between text-[10px] text-slate-400">
              <span>3 秒（快节奏）</span>
              <span>默认 6 秒</span>
              <span>20 秒（慢欣赏）</span>
            </div>
          </div>
        </div>

        {/* 跨日不重复历史去重池状态栏 */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-indigo-500/20 bg-indigo-500/5 px-4 py-3 dark:border-indigo-400/20 dark:bg-indigo-500/10">
          <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
            <span className="inline-flex h-2 w-2 rounded-full bg-emerald-500" />
            <span>
              <strong>跨日防重复保护已启用：</strong>
              已累计记录{" "}
              <span className="font-mono font-black text-indigo-600 dark:text-indigo-300">
                {Array.isArray(gallery.historyIds) ? gallery.historyIds.length : gallery.items.length}
              </span>{" "}
              张历史展示过的作品 PID（最多保留最近 500 张），确保每天自动轮换绝不出现前几天看过的重复旧图。
            </span>
          </div>
          {Array.isArray(gallery.historyIds) && gallery.historyIds.length > 0 && (
            <button
              type="button"
              disabled={saving}
              onClick={() => {
                persist(config, gallery.items, "✅ 已清空历史去重池记录！", []);
              }}
              className="rounded-xl border border-slate-300/70 bg-white/80 px-3 py-1 text-[11px] font-bold text-slate-600 transition hover:border-rose-300 hover:text-rose-600 dark:border-white/10 dark:bg-slate-800/80 dark:text-slate-300"
            >
              重置历史去重记录
            </button>
          )}
        </div>

        {/* 三个标签池：偏好标签、屏蔽画师、屏蔽标签 */}
        <div className="mt-5 grid gap-4 md:grid-cols-3">
          {/* 偏好标签 */}
          <div className="rounded-2xl border border-white/50 bg-white/60 p-4 dark:border-white/10 dark:bg-slate-800/60">
            <label className="mb-2 block text-xs font-bold text-slate-700 dark:text-slate-200">
              ✨ 偏好主题标签（日榜命中优先排前）
            </label>
            <div className="mb-3 flex gap-1.5">
              <input
                type="text"
                value={newPreferredTag}
                onChange={(e) => setNewPreferredTag(e.target.value)}
                onKeyDown={(e) =>
                  e.key === "Enter" &&
                  addChip("preferredTags", newPreferredTag, () => setNewPreferredTag(""))
                }
                placeholder="如：東方Project / 白髪"
                className="min-w-0 flex-1 rounded-xl border border-slate-200/80 bg-white/80 px-2.5 py-1.5 text-xs outline-none focus:border-indigo-400 dark:border-white/10 dark:bg-slate-900/70 dark:text-slate-100"
              />
              <button
                type="button"
                onClick={() =>
                  addChip("preferredTags", newPreferredTag, () => setNewPreferredTag(""))
                }
                className="rounded-xl bg-indigo-500 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-indigo-600"
              >
                添加
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {config.preferredTags.map((t) => (
                <span
                  key={t}
                  className="inline-flex items-center gap-1 rounded-full bg-indigo-500/15 px-2.5 py-1 text-[11px] font-bold text-indigo-600 dark:text-indigo-300"
                >
                  #{t}
                  <button
                    type="button"
                    onClick={() => removeChip("preferredTags", t)}
                    className="hover:text-rose-500"
                  >
                    <X size={11} />
                  </button>
                </span>
              ))}
              {config.preferredTags.length === 0 && (
                <span className="text-[11px] text-slate-400">暂无偏好标签</span>
              )}
            </div>
          </div>

          {/* 屏蔽画师 */}
          <div className="rounded-2xl border border-white/50 bg-white/60 p-4 dark:border-white/10 dark:bg-slate-800/60">
            <label className="mb-2 block text-xs font-bold text-slate-700 dark:text-slate-200">
              🚫 屏蔽画师黑名单（画师名或 UID）
            </label>
            <div className="mb-3 flex gap-1.5">
              <input
                type="text"
                value={newBlockedArtist}
                onChange={(e) => setNewBlockedArtist(e.target.value)}
                onKeyDown={(e) =>
                  e.key === "Enter" &&
                  addChip("blockedArtists", newBlockedArtist, () => setNewBlockedArtist(""))
                }
                placeholder="输入画师名或 UID"
                className="min-w-0 flex-1 rounded-xl border border-slate-200/80 bg-white/80 px-2.5 py-1.5 text-xs outline-none focus:border-indigo-400 dark:border-white/10 dark:bg-slate-900/70 dark:text-slate-100"
              />
              <button
                type="button"
                onClick={() =>
                  addChip("blockedArtists", newBlockedArtist, () => setNewBlockedArtist(""))
                }
                className="rounded-xl bg-rose-500 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-rose-600"
              >
                屏蔽
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {config.blockedArtists.map((a) => (
                <span
                  key={a}
                  className="inline-flex items-center gap-1 rounded-full bg-rose-500/15 px-2.5 py-1 text-[11px] font-bold text-rose-600 dark:text-rose-300"
                >
                  @{a}
                  <button
                    type="button"
                    onClick={() => removeChip("blockedArtists", a)}
                    className="hover:text-slate-800 dark:hover:text-white"
                  >
                    <X size={11} />
                  </button>
                </span>
              ))}
              {config.blockedArtists.length === 0 && (
                <span className="text-[11px] text-slate-400">
                  暂无屏蔽画师（也可在下方卡片一键拉黑）
                </span>
              )}
            </div>
          </div>

          {/* 屏蔽标签 */}
          <div className="rounded-2xl border border-white/50 bg-white/60 p-4 dark:border-white/10 dark:bg-slate-800/60">
            <label className="mb-2 block text-xs font-bold text-slate-700 dark:text-slate-200">
              🏷️ 屏蔽标签黑名单（命中即跳过）
            </label>
            <div className="mb-3 flex gap-1.5">
              <input
                type="text"
                value={newBlockedTag}
                onChange={(e) => setNewBlockedTag(e.target.value)}
                onKeyDown={(e) =>
                  e.key === "Enter" &&
                  addChip("blockedTags", newBlockedTag, () => setNewBlockedTag(""))
                }
                placeholder="如：R-18G / 漫画 / BL"
                className="min-w-0 flex-1 rounded-xl border border-slate-200/80 bg-white/80 px-2.5 py-1.5 text-xs outline-none focus:border-indigo-400 dark:border-white/10 dark:bg-slate-900/70 dark:text-slate-100"
              />
              <button
                type="button"
                onClick={() => addChip("blockedTags", newBlockedTag, () => setNewBlockedTag(""))}
                className="rounded-xl bg-rose-500 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-rose-600"
              >
                屏蔽
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {config.blockedTags.map((t) => (
                <span
                  key={t}
                  className="inline-flex items-center gap-1 rounded-full bg-rose-500/15 px-2.5 py-1 text-[11px] font-bold text-rose-600 dark:text-rose-300"
                >
                  #{t}
                  <button
                    type="button"
                    onClick={() => removeChip("blockedTags", t)}
                    className="hover:text-slate-800 dark:hover:text-white"
                  >
                    <X size={11} />
                  </button>
                </span>
              ))}
              {config.blockedTags.length === 0 && (
                <span className="text-[11px] text-slate-400">暂无屏蔽标签</span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* 2. 手动按 Pixiv ID (PID) 加图 */}
      <div className="rounded-3xl border border-white/50 bg-white/50 p-6 shadow-xl backdrop-blur-xl dark:border-slate-800/60 dark:bg-slate-900/50">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h3 className="text-sm font-black text-slate-800 dark:text-white">
              ➕ 手动指定 Pixiv 作品加入轮换
            </h3>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              输入 Pixiv 作品数字 ID（PID）或完整作品网址，自动解析信息与免防盗链高清图并置顶为第 1 张。
            </p>
          </div>
          <div className="flex flex-1 max-w-md gap-2">
            <input
              type="text"
              value={pidInput}
              onChange={(e) => setPidInput(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && handleAddByPid()}
              placeholder="输入 PID（如 152526309）或 artworks 链接"
              className="min-w-0 flex-1 rounded-xl border border-slate-200/80 bg-white/80 px-3.5 py-2 text-xs text-slate-800 outline-none focus:border-indigo-400 dark:border-white/15 dark:bg-slate-900/70 dark:text-slate-100"
            />
            <button
              type="button"
              disabled={addingPid}
              onClick={handleAddByPid}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-indigo-500 px-4 py-2 text-xs font-black text-white shadow-md shadow-indigo-500/25 transition hover:bg-indigo-600 disabled:opacity-50"
            >
              <Plus size={14} />
              {addingPid ? "解析中..." : "解析并置顶加入"}
            </button>
          </div>
        </div>
      </div>

      {/* 3. 当期轮换插画可视化管理列表 */}
      <div className="rounded-3xl border border-white/50 bg-white/50 p-6 shadow-xl backdrop-blur-xl dark:border-slate-800/60 dark:bg-slate-900/50">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-black text-slate-800 dark:text-white">
              🖼️ 当期轮换美图列表（共 {gallery.items.length} 张，含{" "}
              {gallery.items.filter((x) => x.isSensitive).length} 张防剧透保护）
            </h3>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              榜单日期：{gallery.rankingDate || "最新"} · 点击卡片上的{" "}
              <strong className="text-emerald-600 dark:text-emerald-400">「保留此图」</strong>{" "}
              可在重新抓取时锁住满意作品，只把其余未保留的图片替换掉。
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {loading && <span className="text-xs text-slate-400">正在读取本机列表...</span>}
            <button
              type="button"
              onClick={() => setKeptIds(gallery.items.map((x) => x.id))}
              className="rounded-xl border border-slate-200/80 bg-white/80 px-2.5 py-1.5 text-[11px] font-bold text-slate-600 transition hover:border-emerald-400 hover:text-emerald-600 dark:border-white/10 dark:bg-slate-800/80 dark:text-slate-300"
            >
              全选保留
            </button>
            <button
              type="button"
              onClick={() =>
                setKeptIds((prev) =>
                  gallery.items.map((x) => x.id).filter((id) => !prev.includes(id))
                )
              }
              className="rounded-xl border border-slate-200/80 bg-white/80 px-2.5 py-1.5 text-[11px] font-bold text-slate-600 transition hover:border-indigo-400 hover:text-indigo-600 dark:border-white/10 dark:bg-slate-800/80 dark:text-slate-300"
            >
              反选保留
            </button>
            {keptIds.length > 0 && (
              <button
                type="button"
                onClick={() => setKeptIds([])}
                className="rounded-xl border border-slate-200/80 bg-white/80 px-2.5 py-1.5 text-[11px] font-bold text-rose-500 transition hover:border-rose-400 dark:border-white/10 dark:bg-slate-800/80 dark:text-rose-400"
              >
                取消全部保留 ({keptIds.filter((id) => gallery.items.some((x) => x.id === id)).length})
              </button>
            )}
            <button
              type="button"
              disabled={saving || refreshing}
              onClick={handleRefreshFromPixiv}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-1.5 text-xs font-black text-white shadow-md shadow-emerald-500/25 transition hover:bg-emerald-600 disabled:opacity-50"
            >
              <RefreshCw size={12} className={refreshing ? "animate-spin" : ""} />
              {refreshing
                ? "正在重抓未保留图..."
                : keptIds.filter((id) => gallery.items.some((x) => x.id === id)).length > 0
                ? `保留 ${keptIds.filter((id) => gallery.items.some((x) => x.id === id)).length} 张 · 重抓剩余 ${Math.max(
                    0,
                    config.totalLimit - keptIds.filter((id) => gallery.items.some((x) => x.id === id)).length
                  )} 张`
                : "全部重新抓取"}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {gallery.items.map((item, idx) => {
            const isBlurred = Boolean(item.isSensitive && !previewUnblurIds.includes(item.id));
            const isKept = keptIds.includes(item.id);
            return (
              <div
                key={`${item.id}-${idx}`}
                className={`flex flex-col justify-between overflow-hidden rounded-2xl border bg-white/60 shadow-sm transition dark:bg-slate-800/60 ${
                  isKept
                    ? "border-emerald-400 ring-2 ring-emerald-400/40 dark:border-emerald-400"
                    : "border-white/60 hover:border-indigo-300/60 dark:border-white/10"
                }`}
              >
                <div>
                  <div className="relative aspect-[4/3] w-full overflow-hidden bg-slate-900">
                    {brokenIds.includes(item.id) ? (
                      <div className="flex h-full w-full flex-col items-center justify-center gap-1 bg-slate-900/90 p-3 text-center text-xs text-rose-300">
                        <span>⚠️ 原图已被画师删除 (404)</span>
                        <span className="text-[10px] text-slate-400">可点击下方「移除此图」清理</span>
                      </div>
                    ) : (
                      <img
                        src={item.thumbUrl}
                        alt={item.title}
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        onError={() =>
                          setBrokenIds((prev) => (prev.includes(item.id) ? prev : [...prev, item.id]))
                        }
                        className={`h-full w-full object-cover object-top transition-all duration-500 ${
                          isBlurred ? "scale-110 blur-xl brightness-50" : ""
                        }`}
                      />
                    )}
                    <div className="absolute left-2 top-2 flex items-center gap-1.5">
                      <span className="rounded-full border border-white/25 bg-slate-950/65 px-2 py-0.5 font-mono text-[10px] font-bold text-white backdrop-blur-md">
                        #{pad(idx + 1)}
                      </span>
                      <button
                        type="button"
                        onClick={() => toggleKeepItem(item.id)}
                        title={isKept ? "已锁定保留，重抓时不会替换" : "点击锁定保留此图，重抓时只换掉未保留的图"}
                        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-black backdrop-blur-md transition ${
                          isKept
                            ? "border-emerald-300 bg-emerald-500/90 text-white shadow-sm"
                            : "border-white/25 bg-slate-950/60 text-white/85 hover:bg-emerald-500/75 hover:text-white"
                        }`}
                      >
                        {isKept ? <Check size={10} /> : <Lock size={10} />}
                        {isKept ? "已保留" : "保留此图"}
                      </button>
                    </div>
                    {item.isSensitive && (
                      <button
                        type="button"
                        onClick={() =>
                          setPreviewUnblurIds((prev) =>
                            prev.includes(item.id)
                              ? prev.filter((x) => x !== item.id)
                              : [...prev, item.id]
                          )
                        }
                        className="absolute right-2 top-2 inline-flex items-center gap-1 rounded-full border border-rose-400/50 bg-rose-600/85 px-2 py-0.5 text-[9px] font-black text-white backdrop-blur-md"
                      >
                        {isBlurred ? <Eye size={10} /> : <EyeOff size={10} />}
                        {isBlurred ? "R-18 预览" : "隐藏预览"}
                      </button>
                    )}
                    {isBlurred && (
                      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-1 text-white">
                        <ShieldAlert size={18} className="text-rose-300" />
                        <span className="text-[10px] font-bold text-rose-100">
                          前台默认防剧透模糊
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="p-3">
                    <div className="flex items-start justify-between gap-2">
                      <h4 className="truncate text-xs font-black text-slate-800 dark:text-white">
                        {item.title}
                      </h4>
                      <a
                        href={item.artworkUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        title="在 Pixiv 打开"
                        className="shrink-0 text-slate-400 hover:text-indigo-500"
                      >
                        <ExternalLink size={12} />
                      </a>
                    </div>
                    <p className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-slate-400">
                      @{item.artist} · PID {item.id}
                    </p>
                    <div className="mt-2 flex flex-wrap gap-1">
                      {item.tags.slice(0, 3).map((t) => (
                        <span
                          key={t}
                          className="rounded-md bg-indigo-500/10 px-1.5 py-0.5 text-[9px] text-indigo-600 dark:text-indigo-300"
                        >
                          #{t}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>

                {/* 底部快捷管理按钮组 */}
                <div className="grid grid-cols-2 gap-1.5 border-t border-slate-200/50 bg-white/40 p-2.5 dark:border-white/5 dark:bg-slate-900/40">
                  <button
                    type="button"
                    disabled={saving || idx === 0}
                    onClick={() => handleMoveToTop(item)}
                    className="inline-flex items-center justify-center gap-1 rounded-xl border border-slate-200/80 bg-white/80 py-1.5 text-[10px] font-bold text-slate-600 transition hover:border-indigo-300 hover:text-indigo-600 disabled:opacity-40 dark:border-white/10 dark:bg-slate-800/80 dark:text-slate-300"
                  >
                    <ArrowUp size={11} />
                    {idx === 0 ? "当前首图" : "设为首图"}
                  </button>

                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => handleToggleSensitive(item)}
                    className={`inline-flex items-center justify-center gap-1 rounded-xl border py-1.5 text-[10px] font-bold transition ${
                      item.isSensitive
                        ? "border-rose-400/50 bg-rose-500/15 text-rose-600 dark:text-rose-300"
                        : "border-slate-200/80 bg-white/80 text-slate-600 hover:border-rose-300 dark:border-white/10 dark:bg-slate-800/80 dark:text-slate-300"
                    }`}
                  >
                    <ShieldAlert size={11} />
                    {item.isSensitive ? "取消防剧透" : "设为防剧透"}
                  </button>

                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => handleBlockArtist(item)}
                    className="inline-flex items-center justify-center gap-1 rounded-xl border border-slate-200/80 bg-white/80 py-1.5 text-[10px] font-bold text-amber-600 transition hover:border-amber-400 dark:border-white/10 dark:bg-slate-800/80 dark:text-amber-300"
                  >
                    <Ban size={11} />
                    屏蔽画师
                  </button>

                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => handleRemoveItem(item)}
                    className="inline-flex items-center justify-center gap-1 rounded-xl border border-slate-200/80 bg-white/80 py-1.5 text-[10px] font-bold text-rose-500 transition hover:border-rose-400 dark:border-white/10 dark:bg-slate-800/80 dark:text-rose-400"
                  >
                    <Trash2 size={11} />
                    移除此图
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </motion.div>
  );
}
