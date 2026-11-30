"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Mail, CheckCheck, Pin, Sparkles } from "lucide-react";
import rawAnnouncements from "../data/announcements.json";

export interface AnnouncementItem {
  id: string;
  title: string;
  content: string;
  tag?: string;
  pinned?: boolean;
  createdAt?: string;
}

const STORAGE_KEY = "yz-read-announcements-v1";

function tagStyle(tag?: string) {
  switch (tag) {
    case "维护":
      return "bg-amber-500/15 text-amber-600 border-amber-400/30 dark:text-amber-300";
    case "通知":
      return "bg-emerald-500/15 text-emerald-600 border-emerald-400/30 dark:text-emerald-300";
    default:
      return "bg-indigo-500/15 text-indigo-600 border-indigo-400/30 dark:text-indigo-300";
  }
}

export default function AnnouncementInbox() {
  const [open, setOpen] = useState(false);
  const [readIds, setReadIds] = useState<string[]>([]);
  const [mounted, setMounted] = useState(false);
  const [liveItems, setLiveItems] = useState<AnnouncementItem[]>(
    Array.isArray(rawAnnouncements) ? (rawAnnouncements as AnnouncementItem[]) : []
  );
  const boxRef = useRef<HTMLDivElement>(null);

  const items = useMemo<AnnouncementItem[]>(() => {
    return [...liveItems].sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)));
  }, [liveItems]);

  useEffect(() => {
    setMounted(true);
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
      if (Array.isArray(saved)) {
        setReadIds(saved.filter((x): x is string => typeof x === "string"));
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    const refreshLive = async () => {
      try {
        const cfgRes = await fetch(`/backend_config.json?t=${Date.now()}`);
        const cfg = await cfgRes.json();
        const res = await fetch(`http://127.0.0.1:${cfg.api_port}/api/announcements/list`, {
          cache: "no-store",
        });
        const data = await res.json();
        if (data.success && Array.isArray(data.data)) {
          setLiveItems(data.data);
        }
      } catch {
        // fallback to static json
      }
    };
    refreshLive();

    const handlePointerDown = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  const saveReadIds = (next: string[]) => {
    setReadIds(next);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  const markOneRead = (id: string) => {
    if (readIds.includes(id)) return;
    saveReadIds([...readIds, id]);
  };

  const markAllRead = () => {
    const all = Array.from(new Set([...readIds, ...items.map((i) => i.id)]));
    saveReadIds(all);
  };

  const unreadCount = mounted ? items.filter((i) => !readIds.includes(i.id)).length : 0;

  return (
    <div className="relative" ref={boxRef}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        title="网站公告收件箱"
        aria-label="网站公告收件箱"
        aria-expanded={open}
        className="relative flex h-7 w-7 items-center justify-center rounded-full border border-white/40 bg-white/50 text-slate-600 shadow-sm backdrop-blur-md transition-all hover:border-indigo-400/60 hover:text-indigo-600 dark:border-white/10 dark:bg-slate-800/60 dark:text-slate-300 dark:hover:text-indigo-400"
      >
        <Mail size={13.5} strokeWidth={2.2} />
        {unreadCount > 0 && (
          <span className="absolute -right-0.5 -top-0.5 flex h-2.5 w-2.5">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-indigo-400 opacity-75" />
            <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-indigo-500 ring-1 ring-white dark:ring-slate-900" />
          </span>
        )}
      </button>

      {open && (
        <div className="fixed right-4 top-14 z-[130] w-[calc(100vw-2rem)] max-w-80 rounded-2xl border border-white/45 bg-white/90 p-4 text-left font-normal shadow-2xl backdrop-blur-xl dark:border-white/10 dark:bg-slate-900/95 sm:absolute sm:right-0 sm:top-full sm:mt-3">
          <div className="mb-3 flex items-center justify-between border-b border-slate-200/60 pb-2.5 dark:border-white/10">
            <div className="flex items-center gap-1.5">
              <Sparkles size={14} className="text-indigo-500 dark:text-indigo-400" />
              <span className="text-xs font-black tracking-wider text-slate-800 dark:text-white">
                维护公告收件箱
              </span>
              {unreadCount > 0 && (
                <span className="rounded-full bg-indigo-500/15 px-1.5 py-0.5 text-[10px] font-bold text-indigo-600 dark:text-indigo-300">
                  {unreadCount} 未读
                </span>
              )}
            </div>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={markAllRead}
                className="inline-flex items-center gap-1 text-[10px] font-bold text-slate-500 transition hover:text-indigo-600 dark:text-slate-400 dark:hover:text-indigo-300"
              >
                <CheckCheck size={12} />
                全部已读
              </button>
            )}
          </div>

          {items.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-400 dark:text-slate-500">
              收件箱空空如也，暂无维护公告
            </div>
          ) : (
            <div className="max-h-[60dvh] space-y-2.5 overflow-y-auto pr-1 sm:max-h-80">
              {items.map((item) => {
                const isUnread = mounted && !readIds.includes(item.id);
                return (
                  <div
                    key={item.id}
                    onClick={() => markOneRead(item.id)}
                    className={`cursor-pointer rounded-xl border p-3 transition ${
                      isUnread
                        ? "border-indigo-400/40 bg-indigo-500/5 dark:border-indigo-400/30 dark:bg-indigo-500/10"
                        : "border-white/50 bg-white/40 hover:bg-white/60 dark:border-white/5 dark:bg-slate-800/40 dark:hover:bg-slate-800/60"
                    }`}
                  >
                    <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
                      <span
                        className={`rounded-md border px-1.5 py-0.5 text-[9px] font-bold ${tagStyle(
                          item.tag
                        )}`}
                      >
                        {item.tag || "维护"}
                      </span>
                      {item.pinned && (
                        <span className="inline-flex items-center gap-0.5 rounded-md bg-rose-500/15 px-1.5 py-0.5 text-[9px] font-bold text-rose-500 dark:text-rose-300">
                          <Pin size={9} />
                          置顶
                        </span>
                      )}
                      {item.createdAt && (
                        <span className="ml-auto font-mono text-[9px] text-slate-400">
                          {item.createdAt}
                        </span>
                      )}
                      {isUnread && (
                        <span
                          title="未读"
                          className="h-1.5 w-1.5 shrink-0 rounded-full bg-indigo-500"
                        />
                      )}
                    </div>
                    <h4 className="text-xs font-bold leading-snug text-slate-800 dark:text-slate-100">
                      {item.title}
                    </h4>
                    <p className="mt-1 whitespace-pre-wrap text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
                      {item.content}
                    </p>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
