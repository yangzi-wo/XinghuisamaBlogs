"use client";

import { useEffect, useMemo, useRef, useState } from 'react';
import { CheckCheck, Mail, Pin, X } from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import announcementsDoc from '../data/announcements.json';

export type AnnouncementTag = '维护' | '更新' | '通知';

export type AnnouncementItem = {
  id: string;
  title: string;
  content: string;
  tag: AnnouncementTag;
  pinned?: boolean;
  createdAt: string;
};

const READ_STORAGE_KEY = 'xh-announcements-read-v1';

const TAG_STYLE: Record<AnnouncementTag, string> = {
  维护: 'bg-amber-500/15 text-amber-600 dark:text-amber-300 border-amber-400/30',
  更新: 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 border-indigo-400/30',
  通知: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border-emerald-400/30',
};

export default function AnnouncementInbox() {
  const [open, setOpen] = useState(false);
  const [readIds, setReadIds] = useState<string[]>([]);
  const [mounted, setMounted] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);

  const items = useMemo<AnnouncementItem[]>(() => {
    const raw = Array.isArray((announcementsDoc as { announcements?: unknown }).announcements)
      ? ((announcementsDoc as { announcements: AnnouncementItem[] }).announcements)
      : [];
    return [...raw].sort((a, b) => {
      if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
      return String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
    });
  }, []);

  useEffect(() => {
    setMounted(true);
    try {
      const saved = JSON.parse(localStorage.getItem(READ_STORAGE_KEY) || '[]');
      if (Array.isArray(saved)) {
        setReadIds(saved.filter((x): x is string => typeof x === 'string'));
      }
    } catch {
      /* ignore storage errors */
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const persistRead = (nextIds: string[]) => {
    setReadIds(nextIds);
    try {
      localStorage.setItem(READ_STORAGE_KEY, JSON.stringify(nextIds));
    } catch {
      /* ignore storage errors */
    }
  };

  const unreadCount = mounted
    ? items.filter((item) => !readIds.includes(item.id)).length
    : 0;

  const markRead = (id: string) => {
    if (readIds.includes(id)) return;
    persistRead([...readIds, id]);
  };

  const markAllRead = () => {
    persistRead(items.map((item) => item.id));
  };

  return (
    <div ref={boxRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={unreadCount > 0 ? `维护公告收件箱，${unreadCount} 条未读` : '维护公告收件箱'}
        aria-expanded={open}
        title="维护公告收件箱"
        className="relative flex h-8 w-8 items-center justify-center rounded-full border border-white/40 bg-white/50 text-slate-600 shadow-sm backdrop-blur-md transition-all hover:border-indigo-400/60 hover:text-indigo-600 dark:border-white/10 dark:bg-slate-800/60 dark:text-slate-300 dark:hover:text-indigo-300"
      >
        <Mail size={14} />
        {unreadCount > 0 && (
          <span
            aria-hidden="true"
            className="absolute -right-0.5 -top-0.5 flex h-2.5 w-2.5 items-center justify-center"
          >
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-rose-400 opacity-75" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-rose-500 ring-2 ring-white dark:ring-slate-900" />
          </span>
        )}
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 8, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.96 }}
            transition={{ duration: 0.18, ease: 'easeOut' }}
            className="absolute right-0 mt-2.5 w-[min(20rem,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-white/50 bg-white/85 shadow-2xl backdrop-blur-xl dark:border-white/15 dark:bg-slate-900/90 z-[80]"
          >
            <div className="flex items-center justify-between border-b border-slate-200/60 px-4 py-3 dark:border-white/10">
              <div className="flex items-center gap-2">
                <Mail size={14} className="text-indigo-500 dark:text-indigo-400" />
                <span className="text-xs font-black tracking-wide text-slate-800 dark:text-white">
                  维护公告
                </span>
                {unreadCount > 0 && (
                  <span className="rounded-full bg-rose-500/15 px-1.5 py-0.5 text-[10px] font-bold text-rose-500">
                    {unreadCount} 未读
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1.5">
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={markAllRead}
                    className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[10px] font-bold text-indigo-600 transition hover:bg-indigo-500/10 dark:text-indigo-300"
                  >
                    <CheckCheck size={12} />
                    全部已读
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="关闭收件箱"
                  className="rounded-lg p-1 text-slate-400 transition hover:bg-slate-200/60 hover:text-slate-600 dark:hover:bg-white/10 dark:hover:text-slate-200"
                >
                  <X size={13} />
                </button>
              </div>
            </div>

            <div className="max-h-80 overflow-y-auto divide-y divide-slate-200/50 dark:divide-white/5">
              {items.length === 0 ? (
                <div className="px-4 py-8 text-center">
                  <p className="text-xs font-medium text-slate-400">暂无维护公告</p>
                </div>
              ) : (
                items.map((item) => {
                  const isUnread = mounted && !readIds.includes(item.id);
                  const tagCls = TAG_STYLE[item.tag] ?? TAG_STYLE['通知'];
                  return (
                    <div
                      key={item.id}
                      onClick={() => markRead(item.id)}
                      className={`cursor-pointer px-4 py-3 transition-colors ${
                        isUnread
                          ? 'bg-indigo-500/[0.06] hover:bg-indigo-500/10'
                          : 'hover:bg-slate-500/[0.04]'
                      }`}
                    >
                      <div className="mb-1.5 flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-1.5">
                          {isUnread && (
                            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-rose-500" />
                          )}
                          <span className={`shrink-0 rounded-md border px-1.5 py-0.5 text-[9px] font-bold ${tagCls}`}>
                            {item.tag || '通知'}
                          </span>
                          {item.pinned && (
                            <span className="inline-flex shrink-0 items-center gap-0.5 text-[9px] font-bold text-indigo-500 dark:text-indigo-300">
                              <Pin size={9} />
                              置顶
                            </span>
                          )}
                        </div>
                        <span className="shrink-0 font-mono text-[10px] text-slate-400">
                          {item.createdAt}
                        </span>
                      </div>
                      <h4 className="text-xs font-bold leading-5 text-slate-800 dark:text-slate-100">
                        {item.title}
                      </h4>
                      <p className="mt-1 whitespace-pre-wrap text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
                        {item.content}
                      </p>
                    </div>
                  );
                })
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
