"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, ChevronLeft, ChevronRight, Eye, EyeOff, Minus, Plus, RefreshCw, ShieldAlert, Sparkles, X } from "lucide-react";
import fallbackData from "../data/dailyPixiv.json";
import pixivConfig from "../data/pixivConfig.json";

export interface PixivIllustItem {
  id: string;
  rank: number;
  title: string;
  artist: string;
  artistId?: string;
  imageUrl: string;
  thumbUrl: string;
  artworkUrl: string;
  tags: string[];
  width?: number;
  height?: number;
  date?: string;
  isSensitive?: boolean;
}

const pad = (n: number) => String(n).padStart(2, "0");

export default function DailyPixivGallery() {
  const [items, setItems] = useState<PixivIllustItem[]>(
    Array.isArray(fallbackData?.items) ? (fallbackData.items as PixivIllustItem[]) : []
  );
  const [rankingDate, setRankingDate] = useState<string>(fallbackData?.rankingDate || "今日精选");
  const [syncing, setSyncing] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [lightboxItem, setLightboxItem] = useState<PixivIllustItem | null>(null);
  const [revealedIds, setRevealedIds] = useState<string[]>([]);

  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const swiped = useRef(false);

  // 打开本地管理器首页时，实时读取磁盘最新 dailyPixiv.json（避免静态打包旧缓存）
  useEffect(() => {
    let active = true;
    fetch("/api/pixiv-local", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (active && data?.success && Array.isArray(data.gallery?.items) && data.gallery.items.length > 0) {
          setItems(data.gallery.items);
          if (data.gallery.rankingDate) setRankingDate(data.gallery.rankingDate);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const handleSyncRemote = async () => {
    if (syncing) return;
    setSyncing(true);
    try {
      const res = await fetch("/api/pixiv-local", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "sync-remote" }),
      });
      const data = await res.json();
      if (data?.success && Array.isArray(data.gallery?.items) && data.gallery.items.length > 0) {
        setItems(data.gallery.items);
        if (data.gallery.rankingDate) setRankingDate(data.gallery.rankingDate);
        setActiveIndex(0);
      }
    } catch {
      // ignore
    } finally {
      setSyncing(false);
    }
  };

  const intervalMs = Math.max(3, Math.min(30, Number((pixivConfig as any)?.intervalSeconds || 6))) * 1000;
  useEffect(() => {
    if (items.length < 2 || hovered || expanded || lightboxItem) return;
    const timer = setTimeout(() => {
      setActiveIndex((prev) => (prev + 1) % items.length);
    }, intervalMs);
    return () => clearTimeout(timer);
  }, [items.length, hovered, expanded, lightboxItem, activeIndex, intervalMs]);

  useEffect(() => {
    if (!lightboxItem) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setLightboxItem(null);
      else if (e.key === "ArrowRight") stepLightbox(1);
      else if (e.key === "ArrowLeft") stepLightbox(-1);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [lightboxItem, items]);

  if (items.length === 0) return null;

  const current = items[activeIndex % items.length] || items[0];
  const isCurrentBlocked = Boolean(current.isSensitive && !revealedIds.includes(current.id));

  const toggleReveal = (id: string) => {
    setRevealedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleImageError = (failedId: string) => {
    setItems((prev) => (prev.length > 1 ? prev.filter((x) => x.id !== failedId) : prev));
  };

  const stepSlide = (delta: 1 | -1) => {
    setActiveIndex((prev) => (prev + delta + items.length) % items.length);
  };

  const stepLightbox = (delta: 1 | -1) => {
    if (!lightboxItem || items.length < 2) return;
    const idx = items.findIndex((i) => i.id === lightboxItem.id);
    const nextIdx = ((idx >= 0 ? idx : 0) + delta + items.length) % items.length;
    setLightboxItem(items[nextIdx]);
    setActiveIndex(nextIdx);
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    const t = e.touches[0];
    if (!t) return;
    touchStart.current = { x: t.clientX, y: t.clientY };
    swiped.current = false;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    const start = touchStart.current;
    const t = e.changedTouches[0];
    touchStart.current = null;
    if (!start || !t) return;
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.2) {
      swiped.current = true;
      stepSlide(dx < 0 ? 1 : -1);
    }
  };

  return (
    <>
      <section
        aria-label="Pixiv 每日轮换美图"
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        className="overflow-hidden rounded-3xl border border-white/40 bg-white/40 shadow-xl backdrop-blur-md dark:border-white/10 dark:bg-slate-800/50"
      >
        <div
          onTouchStart={handleTouchStart}
          onTouchEnd={handleTouchEnd}
          onClick={() => {
            if (swiped.current) {
              swiped.current = false;
              return;
            }
            if (isCurrentBlocked) {
              toggleReveal(current.id);
              return;
            }
            setLightboxItem(current);
          }}
          className="group relative min-h-[225px] w-full cursor-pointer touch-pan-y overflow-hidden bg-slate-900 text-left sm:min-h-[255px]"
        >
          {items.map((item, idx) => {
            const isCurrent = idx === activeIndex % items.length;
            const blocked = Boolean(item.isSensitive && !revealedIds.includes(item.id));
            return (
              <img
                key={item.id}
                src={item.imageUrl}
                alt={isCurrent ? item.title : ""}
                aria-hidden={!isCurrent}
                loading={idx === 0 ? "eager" : "lazy"}
                referrerPolicy="no-referrer"
                style={{ opacity: isCurrent ? 1 : 0 }}
                className={`absolute inset-0 h-full w-full object-cover object-[center_28%] transition-all duration-700 ${
                  blocked ? "scale-110 blur-2xl brightness-50" : "scale-100 blur-0"
                }`}
              />
            );
          })}

          <span
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-r from-slate-950/85 via-slate-950/45 to-slate-950/10 sm:via-slate-950/35"
          />
          <span
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-t from-slate-950/75 via-transparent to-slate-950/25"
          />

          <div
            role="group"
            aria-label="切换今日 Pixiv 插画"
            onClick={(e) => e.stopPropagation()}
            className="absolute right-4 top-5 z-10 flex max-w-[52%] flex-wrap items-center justify-end gap-1 sm:right-8 sm:top-7 sm:max-w-none sm:gap-1.5"
          >
            {items.map((item, idx) => {
              const active = idx === activeIndex % items.length;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-label={`切换到第 ${idx + 1} 张插画：${item.title}`}
                  aria-current={active ? "true" : undefined}
                  onClick={() => setActiveIndex(idx)}
                  className={`h-1.5 rounded-full transition-all duration-300 ${
                    active
                      ? "w-4 bg-indigo-400 shadow-sm shadow-indigo-500/40 sm:w-5"
                      : item.isSensitive
                        ? "w-1.5 bg-rose-400/60 hover:bg-rose-300"
                        : "w-1.5 bg-white/40 hover:bg-white/75"
                  }`}
                />
              );
            })}
          </div>

          <div className="relative flex min-h-[225px] flex-col justify-between p-5 sm:min-h-[255px] sm:px-8 sm:py-6">
            <div className="flex min-h-8 items-center gap-2 pr-44 text-[9px] font-bold tracking-[0.2em] text-white/75 sm:text-[10px]">
              <span className="hidden rounded-md border border-white/15 bg-white/10 px-2 py-1 tracking-[0.15em] backdrop-blur-sm sm:inline">
                DAILY PIXIV
              </span>
              <span className="font-mono tracking-wider">{rankingDate}</span>
              <span className="truncate text-white/55">
                / 每日美图 · #{pad(current.rank)}
              </span>
              {current.isSensitive && (
                <span className="rounded-full border border-rose-400/50 bg-rose-500/25 px-2 py-0.5 text-[9px] font-black tracking-wider text-rose-200 backdrop-blur-sm">
                  R-18 / 防剧透
                </span>
              )}
            </div>

            <div className="my-3 max-w-[88%] sm:max-w-[70%]">
              <span className="mb-1 flex items-center gap-1.5 text-[10px] tracking-[0.24em] text-indigo-200/90">
                <Sparkles size={11} />
                Pixiv 日榜精选 ({(activeIndex % items.length) + 1}/{items.length})
              </span>
              <h3 className="truncate text-2xl font-black leading-snug tracking-wide text-white drop-shadow-md sm:text-[28px]">
                {current.title}
              </h3>
              <p className="mt-1.5 truncate text-[11px] tracking-wide text-white/80 sm:text-xs">
                画师：{current.artist}
              </p>

              {current.isSensitive && (
                <div
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleReveal(current.id);
                  }}
                  className="mt-2.5 inline-flex items-center gap-2 rounded-full border border-rose-300/40 bg-slate-950/65 px-3.5 py-1.5 text-[11px] font-bold text-rose-100 shadow-lg backdrop-blur-md transition hover:border-rose-300/80 hover:bg-slate-950/85"
                >
                  <ShieldAlert size={13} className="text-rose-400" />
                  <span>
                    {isCurrentBlocked
                      ? "防剧透 / R-18 内容提醒 · 点击解除模糊查看"
                      : "已解除防剧透模糊 · 点击重新隐藏"}
                  </span>
                </div>
              )}
            </div>

            <div className="flex items-end justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2 text-[10px] text-white/75">
                {current.tags.slice(0, 4).map((tag) => (
                  <span
                    key={tag}
                    className={`rounded-full border px-2 py-0.5 backdrop-blur-sm ${
                      tag.toUpperCase().includes("R-18")
                        ? "border-rose-400/50 bg-rose-500/25 text-rose-200"
                        : "border-white/15 bg-white/10"
                    }`}
                  >
                    #{tag}
                  </span>
                ))}
              </div>

              <div
                onClick={(e) => e.stopPropagation()}
                className="flex shrink-0 items-center gap-2 text-white/90"
              >
                <button
                  type="button"
                  disabled={syncing}
                  onClick={handleSyncRemote}
                  title="从云端同步今日最新自动轮换的美图列表"
                  className="inline-flex items-center gap-1 rounded-full border border-emerald-300/40 bg-emerald-500/20 px-3 py-1.5 text-[10px] font-bold tracking-wide text-emerald-100 backdrop-blur-sm transition hover:border-emerald-300/80 hover:bg-emerald-500/35 disabled:opacity-50"
                >
                  <RefreshCw size={12} className={syncing ? "animate-spin" : ""} />
                  {syncing ? "同步中..." : "刷新今日美图"}
                </button>
                <button
                  type="button"
                  onClick={() => setLightboxItem(current)}
                  className="hidden items-center gap-1 rounded-full border border-white/25 bg-white/10 px-3 py-1.5 text-[10px] tracking-wide backdrop-blur-sm transition hover:border-white/50 hover:bg-white/20 sm:inline-flex"
                >
                  <Eye size={12} />
                  高清预览
                </button>
                <button
                  type="button"
                  aria-expanded={expanded}
                  onClick={() => setExpanded((v) => !v)}
                  className="inline-flex items-center gap-2"
                >
                  <span className="hidden text-[10px] tracking-wide sm:inline">
                    {expanded ? "收起今日画廊" : `展开 ${items.length} 张美图`}
                  </span>
                  <span className="flex h-8 w-8 items-center justify-center rounded-full border border-white/30 bg-white/10 backdrop-blur-sm transition duration-500 hover:border-white/60 hover:bg-white/20 sm:h-9 sm:w-9">
                    {expanded ? <Minus size={16} /> : <Plus size={16} />}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>

        {expanded && (
          <div className="border-t border-white/30 px-5 py-5 sm:px-7 sm:py-6 dark:border-white/10">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-baseline gap-2.5">
                <h4 className="text-sm font-bold tracking-wider text-slate-800 dark:text-white">
                  今日 Pixiv 插画轮换 Top {items.length}
                </h4>
                <span className="text-[10px] text-slate-500 dark:text-slate-400">
                  {rankingDate} · 含 R-18 / 敏感内容自动打上防剧透模糊提醒
                </span>
              </div>
              <a
                href={current.artworkUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[11px] font-bold text-indigo-600 hover:underline dark:text-indigo-300"
              >
                当前作品 Pixiv 主页
                <ArrowUpRight size={13} />
              </a>
            </div>

            <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 md:grid-cols-5">
              {items.map((item, idx) => {
                const isSelected = idx === activeIndex % items.length;
                const blocked = Boolean(item.isSensitive && !revealedIds.includes(item.id));
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveIndex(idx);
                      setLightboxItem(item);
                    }}
                    className={`group relative flex flex-col overflow-hidden rounded-2xl border text-left transition-all duration-300 hover:-translate-y-0.5 ${
                      isSelected
                        ? "border-indigo-400/70 bg-indigo-500/10 ring-2 ring-indigo-400/40"
                        : "border-white/40 bg-white/30 hover:border-indigo-300/60 dark:border-white/10 dark:bg-slate-900/35"
                    }`}
                  >
                    <div className="relative aspect-[4/3] w-full overflow-hidden bg-slate-900/60">
                      <img
                        src={item.thumbUrl}
                        alt={item.title}
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        onError={() => handleImageError(item.id)}
                        className={`h-full w-full object-cover object-top transition-all duration-500 ${
                          blocked
                            ? "scale-110 blur-xl brightness-50"
                            : "group-hover:scale-105"
                        }`}
                      />
                      <span className="absolute left-2 top-2 rounded-full border border-white/25 bg-slate-950/60 px-2 py-0.5 font-mono text-[9px] font-bold text-white backdrop-blur-md">
                        #{pad(item.rank)}
                      </span>
                      {item.isSensitive && (
                        <span className="absolute right-2 top-2 rounded-full border border-rose-400/50 bg-rose-600/80 px-1.5 py-0.5 text-[8px] font-black text-white backdrop-blur-md">
                          R-18
                        </span>
                      )}
                      {blocked && (
                        <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 bg-slate-950/35 p-2 text-center text-white backdrop-blur-[2px]">
                          <ShieldAlert size={16} className="text-rose-300" />
                          <span className="text-[10px] font-bold tracking-wider text-rose-100">
                            防剧透内容提醒
                          </span>
                        </div>
                      )}
                    </div>
                    <div className="p-2.5">
                      <p className="truncate text-xs font-bold text-slate-800 group-hover:text-indigo-600 dark:text-slate-100 dark:group-hover:text-indigo-300">
                        {item.title}
                      </p>
                      <p className="mt-0.5 truncate text-[10px] text-slate-500 dark:text-slate-400">
                        @{item.artist}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {lightboxItem && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`插画预览：${lightboxItem.title}`}
          onClick={() => setLightboxItem(null)}
          className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/75 p-3 backdrop-blur-md sm:p-6"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[90dvh] w-full max-w-4xl flex-col overflow-hidden rounded-3xl border border-white/30 bg-white/85 text-slate-800 shadow-2xl backdrop-blur-xl dark:border-white/15 dark:bg-slate-900/85 dark:text-slate-100"
          >
            <div className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-200/50 px-5 py-3.5 dark:border-white/10">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="rounded-full bg-indigo-500/15 px-2 py-0.5 font-mono text-[10px] font-bold text-indigo-600 dark:text-indigo-300">
                    #{pad(lightboxItem.rank)}
                  </span>
                  {lightboxItem.isSensitive && (
                    <span className="rounded-full bg-rose-500/15 px-2 py-0.5 text-[10px] font-bold text-rose-600 dark:text-rose-300">
                      R-18 / 敏感内容
                    </span>
                  )}
                  <h3 className="truncate text-sm font-black sm:text-base">
                    {lightboxItem.title}
                  </h3>
                </div>
                <p className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-slate-400">
                  画师：{lightboxItem.artist} · PID {lightboxItem.id}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                {lightboxItem.isSensitive && (
                  <button
                    type="button"
                    onClick={() => toggleReveal(lightboxItem.id)}
                    className="inline-flex items-center gap-1 rounded-full border border-rose-400/40 bg-rose-500/10 px-3 py-1 text-[11px] font-bold text-rose-600 transition hover:bg-rose-500/20 dark:text-rose-300"
                  >
                    {revealedIds.includes(lightboxItem.id) ? (
                      <>
                        <EyeOff size={13} />
                        重新打码
                      </>
                    ) : (
                      <>
                        <Eye size={13} />
                        解除模糊
                      </>
                    )}
                  </button>
                )}
                <button
                  type="button"
                  aria-label="关闭大图预览"
                  onClick={() => setLightboxItem(null)}
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-slate-200/70 bg-white/60 text-slate-600 transition hover:bg-white dark:border-white/15 dark:bg-slate-800/70 dark:text-slate-200"
                >
                  <X size={16} />
                </button>
              </div>
            </div>

            <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden bg-slate-950/30 p-3 sm:p-5">
              <button
                type="button"
                aria-label="上一张插画"
                onClick={() => stepLightbox(-1)}
                className="absolute left-3 z-20 flex h-9 w-9 items-center justify-center rounded-full border border-white/25 bg-slate-950/55 text-white backdrop-blur-md transition hover:bg-slate-950/80"
              >
                <ChevronLeft size={18} />
              </button>
              <img
                src={lightboxItem.imageUrl}
                alt={lightboxItem.title}
                referrerPolicy="no-referrer"
                className={`max-h-[66dvh] w-auto max-w-full rounded-2xl object-contain shadow-xl transition-all duration-500 ${
                  lightboxItem.isSensitive && !revealedIds.includes(lightboxItem.id)
                    ? "scale-105 blur-2xl brightness-50"
                    : "scale-100 blur-0"
                }`}
              />
              {lightboxItem.isSensitive && !revealedIds.includes(lightboxItem.id) && (
                <div className="absolute inset-0 z-10 flex items-center justify-center p-4">
                  <div className="max-w-xs rounded-3xl border border-white/30 bg-slate-900/80 p-6 text-center text-white shadow-2xl backdrop-blur-xl">
                    <ShieldAlert size={28} className="mx-auto mb-2.5 text-rose-400" />
                    <h4 className="text-sm font-black tracking-wide">
                      防剧透 / R-18 内容提醒
                    </h4>
                    <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
                      该插画包含 R-18 或敏感标签，已自动启用毛玻璃防剧透遮罩。
                    </p>
                    <button
                      type="button"
                      onClick={() => toggleReveal(lightboxItem.id)}
                      className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-rose-500 px-4 py-2 text-xs font-black text-white shadow-lg shadow-rose-500/30 transition hover:bg-rose-600"
                    >
                      <Eye size={14} />
                      点击显示原图
                    </button>
                  </div>
                </div>
              )}
              <button
                type="button"
                aria-label="下一张插画"
                onClick={() => stepLightbox(1)}
                className="absolute right-3 z-20 flex h-9 w-9 items-center justify-center rounded-full border border-white/25 bg-slate-950/55 text-white backdrop-blur-md transition hover:bg-slate-950/80"
              >
                <ChevronRight size={18} />
              </button>
            </div>

            <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-slate-200/50 px-5 py-3.5 dark:border-white/10">
              <div className="flex flex-wrap gap-1.5">
                {lightboxItem.tags.map((tag) => (
                  <span
                    key={tag}
                    className={`rounded-full px-2.5 py-0.5 text-[10px] font-medium ${
                      tag.toUpperCase().includes("R-18")
                        ? "bg-rose-500/15 font-bold text-rose-600 dark:text-rose-300"
                        : "bg-indigo-500/10 text-indigo-600 dark:text-indigo-300"
                    }`}
                  >
                    #{tag}
                  </span>
                ))}
              </div>
              <a
                href={lightboxItem.artworkUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 border-b border-indigo-400/70 py-0.5 text-xs font-bold text-indigo-600 transition hover:border-indigo-600 dark:text-indigo-300"
              >
                前往 Pixiv 查看原图
                <ArrowUpRight size={14} />
              </a>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
