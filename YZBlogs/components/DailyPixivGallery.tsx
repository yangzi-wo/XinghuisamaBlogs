"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, ChevronLeft, ChevronRight, Eye, Minus, Plus, Sparkles, X } from "lucide-react";
import fallbackData from "../data/dailyPixiv.json";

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
}

const pad = (n: number) => String(n).padStart(2, "0");

export default function DailyPixivGallery() {
  const [items, setItems] = useState<PixivIllustItem[]>(
    Array.isArray(fallbackData?.items) ? (fallbackData.items as PixivIllustItem[]) : []
  );
  const [rankingDate, setRankingDate] = useState<string>(fallbackData?.rankingDate || "今日精选");
  const [activeIndex, setActiveIndex] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [lightboxItem, setLightboxItem] = useState<PixivIllustItem | null>(null);

  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const swiped = useRef(false);

  // 尝试从云端 Pages Function 拉取当日最新一期榜单（失败则无缝使用静态 JSON）
  useEffect(() => {
    let active = true;
    fetch("/api/pixiv-daily")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (active && data?.ok && Array.isArray(data.items) && data.items.length > 0) {
          setItems(data.items);
          if (data.rankingDate) setRankingDate(data.rankingDate);
        }
      })
      .catch(() => {
        // 本地静态导出或开发模式使用 dailyPixiv.json
      });
    return () => {
      active = false;
    };
  }, []);

  // 自动轮播（悬停、展开画廊或打开灯箱时暂停）
  useEffect(() => {
    if (items.length < 2 || hovered || expanded || lightboxItem) return;
    const timer = setTimeout(() => {
      setActiveIndex((prev) => (prev + 1) % items.length);
    }, 6500);
    return () => clearTimeout(timer);
  }, [items.length, hovered, expanded, lightboxItem, activeIndex]);

  // 灯箱键盘快捷键（Esc 关闭，左右方向键切图）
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
        {/* 主轮播海报区 */}
        <div
          onTouchStart={handleTouchStart}
          onTouchEnd={handleTouchEnd}
          onClick={() => {
            if (swiped.current) {
              swiped.current = false;
              return;
            }
            setLightboxItem(current);
          }}
          className="group relative min-h-[220px] w-full cursor-pointer touch-pan-y overflow-hidden bg-slate-900 text-left sm:min-h-[250px]"
        >
          {items.map((item, idx) => {
            const isCurrent = idx === activeIndex % items.length;
            return (
              <img
                key={item.id}
                src={item.imageUrl}
                alt={isCurrent ? item.title : ""}
                aria-hidden={!isCurrent}
                loading={idx === 0 ? "eager" : "lazy"}
                referrerPolicy="no-referrer"
                style={{ opacity: isCurrent ? 1 : 0 }}
                className="absolute inset-0 h-full w-full object-cover object-[center_28%] transition-opacity duration-700"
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

          {/* 右上角：与每日选刊同款靛紫药丸指示条（10 张） */}
          <div
            role="group"
            aria-label="切换今日 Pixiv 插画"
            onClick={(e) => e.stopPropagation()}
            className="absolute right-5 top-6 z-10 flex items-center gap-1.5 sm:right-8 sm:top-7"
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
                      ? "w-5 bg-indigo-400 shadow-sm shadow-indigo-500/40"
                      : "w-1.5 bg-white/40 hover:bg-white/75"
                  }`}
                />
              );
            })}
          </div>

          {/* 海报文字与操作层 */}
          <div className="relative flex min-h-[220px] flex-col justify-between p-5 sm:min-h-[250px] sm:px-8 sm:py-6">
            <div className="flex min-h-8 items-center gap-2.5 pr-44 text-[9px] font-bold tracking-[0.2em] text-white/75 sm:text-[10px]">
              <span className="hidden rounded-md border border-white/15 bg-white/10 px-2 py-1 tracking-[0.15em] backdrop-blur-sm sm:inline">
                DAILY PIXIV
              </span>
              <span className="font-mono tracking-wider">{rankingDate}</span>
              <span className="truncate text-white/55">
                / 每日美图轮换 · #{pad(current.rank)}
              </span>
            </div>

            <div className="my-3 max-w-[88%] sm:max-w-[70%]">
              <span className="mb-1 flex items-center gap-1.5 text-[10px] tracking-[0.24em] text-indigo-200/90">
                <Sparkles size={11} />
                Pixiv 日榜精选 ({ (activeIndex % items.length) + 1 }/{items.length})
              </span>
              <h3 className="truncate text-2xl font-black leading-snug tracking-wide text-white drop-shadow-md sm:text-[28px]">
                {current.title}
              </h3>
              <p className="mt-1.5 truncate text-[11px] tracking-wide text-white/80 sm:text-xs">
                画师：{current.artist}
              </p>
            </div>

            <div className="flex items-end justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2 text-[10px] text-white/75">
                {current.tags.slice(0, 4).map((tag) => (
                  <span
                    key={tag}
                    className="rounded-full border border-white/15 bg-white/10 px-2 py-0.5 backdrop-blur-sm"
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

        {/* 展开的 10 张缩略图网格 */}
        {expanded && (
          <div className="border-t border-white/30 px-5 py-5 sm:px-7 sm:py-6 dark:border-white/10">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-baseline gap-2.5">
                <h4 className="text-sm font-bold tracking-wider text-slate-800 dark:text-white">
                  今日 Pixiv 插画日榜 Top {items.length}
                </h4>
                <span className="text-[10px] text-slate-500 dark:text-slate-400">
                  {rankingDate} · 点击任意插画可切换主图并放大预览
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
                    <div className="relative aspect-[4/3] w-full overflow-hidden bg-slate-900/40">
                      <img
                        src={item.thumbUrl}
                        alt={item.title}
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover object-top transition-transform duration-500 group-hover:scale-105"
                      />
                      <span className="absolute left-2 top-2 rounded-full border border-white/25 bg-slate-950/60 px-2 py-0.5 font-mono text-[9px] font-bold text-white backdrop-blur-md">
                        #{pad(item.rank)}
                      </span>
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

      {/* 高清大图灯箱弹窗 */}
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
            {/* 顶部信息栏 */}
            <div className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-200/50 px-5 py-3.5 dark:border-white/10">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="rounded-full bg-indigo-500/15 px-2 py-0.5 font-mono text-[10px] font-bold text-indigo-600 dark:text-indigo-300">
                    #{pad(lightboxItem.rank)}
                  </span>
                  <h3 className="truncate text-sm font-black sm:text-base">
                    {lightboxItem.title}
                  </h3>
                </div>
                <p className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-slate-400">
                  画师：{lightboxItem.artist} · PID {lightboxItem.id}
                </p>
              </div>
              <button
                type="button"
                aria-label="关闭大图预览"
                onClick={() => setLightboxItem(null)}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-slate-200/70 bg-white/60 text-slate-600 transition hover:bg-white dark:border-white/15 dark:bg-slate-800/70 dark:text-slate-200"
              >
                <X size={16} />
              </button>
            </div>

            {/* 图片展示区 */}
            <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-y-auto bg-slate-950/20 p-3 sm:p-5">
              <button
                type="button"
                aria-label="上一张插画"
                onClick={() => stepLightbox(-1)}
                className="absolute left-3 z-10 flex h-9 w-9 items-center justify-center rounded-full border border-white/25 bg-slate-950/55 text-white backdrop-blur-md transition hover:bg-slate-950/80"
              >
                <ChevronLeft size={18} />
              </button>
              <img
                src={lightboxItem.imageUrl}
                alt={lightboxItem.title}
                referrerPolicy="no-referrer"
                className="max-h-[66dvh] w-auto max-w-full rounded-2xl object-contain shadow-xl"
              />
              <button
                type="button"
                aria-label="下一张插画"
                onClick={() => stepLightbox(1)}
                className="absolute right-3 z-10 flex h-9 w-9 items-center justify-center rounded-full border border-white/25 bg-slate-950/55 text-white backdrop-blur-md transition hover:bg-slate-950/80"
              >
                <ChevronRight size={18} />
              </button>
            </div>

            {/* 底部标签与原图链接 */}
            <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-slate-200/50 px-5 py-3.5 dark:border-white/10">
              <div className="flex flex-wrap gap-1.5">
                {lightboxItem.tags.map((tag) => (
                  <span
                    key={tag}
                    className="rounded-full bg-indigo-500/10 px-2.5 py-0.5 text-[10px] font-medium text-indigo-600 dark:text-indigo-300"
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
