"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Mail, CheckCheck, Pin, Sparkles, Heart, MessageCircle, Bell, Megaphone } from "lucide-react";
import rawAnnouncements from "../data/announcements.json";
import { useLanguage } from "./LanguageProvider";

export interface AnnouncementItem {
  id: string;
  title: string;
  content: string;
  tag?: string;
  pinned?: boolean;
  createdAt?: string;
}

interface InteractionNotice {
  id: number;
  type: "like" | "reply" | "system";
  comment_id: number;
  target_comment_id: number;
  page_path: string;
  excerpt: string;
  is_read: number;
  created_at: string;
  actor_username: string;
  actor_avatar: string;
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

function formatPageLabel(pagePath: string): string {
  if (pagePath === "/" || pagePath === "") return "首页";
  if (pagePath.startsWith("/posts/")) return "技术文章";
  if (pagePath.startsWith("/chatter/")) return "杂谈随笔";
  if (pagePath.startsWith("/moments")) return "生活动态";
  if (pagePath.startsWith("/friends")) return "友情链接";
  if (pagePath.startsWith("/about")) return "关于页面";
  if (pagePath.startsWith("/music")) return "音乐空间";
  return "评论区";
}

function buildJumpUrl(notice: InteractionNotice): { href: string; momentId?: string } {
  const anchor = notice.comment_id > 0 ? `#comment-${notice.comment_id}` : "";
  const safePath = notice.page_path || "/";
  if (safePath.startsWith("/moments/")) {
    const segments = safePath.split("/").filter(Boolean);
    const momentId = segments[segments.length - 1] || "";
    if (momentId) {
      return {
        href: `/moments?openMoment=${encodeURIComponent(momentId)}${anchor}`,
        momentId,
      };
    }
    return { href: `/moments${anchor}` };
  }
  return { href: `${safePath}${anchor}` };
}

export default function AnnouncementInbox() {
  const router = useRouter();
  const pathname = usePathname() || "/";
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<"notices" | "announcements">("announcements");
  const [readIds, setReadIds] = useState<string[]>([]);
  const [mounted, setMounted] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const [notices, setNotices] = useState<InteractionNotice[]>([]);
  const [noticeUnreadCount, setNoticeUnreadCount] = useState(0);
  const boxRef = useRef<HTMLDivElement>(null);

  const items = useMemo<AnnouncementItem[]>(() => {
    const list = Array.isArray(rawAnnouncements) ? (rawAnnouncements as AnnouncementItem[]) : [];
    return [...list].sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)));
  }, []);

  const loadNotifications = useCallback(async () => {
    try {
      if (typeof window !== "undefined") {
        const h = window.location.hostname;
        if (h === "localhost" || h === "127.0.0.1") return;
      }
      const res = await fetch("/api/notifications", { credentials: "same-origin", cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as {
        authenticated?: boolean;
        unread_count?: number;
        notifications?: InteractionNotice[];
      };
      setAuthenticated(Boolean(data.authenticated));
      const list = Array.isArray(data.notifications) ? data.notifications : [];
      setNotices(list);
      const unread = Number(data.unread_count || 0);
      setNoticeUnreadCount(unread);
      if (unread > 0) {
        setTab("notices");
      }
    } catch {
      // ignore in static preview
    }
  }, []);

  useEffect(() => {
    setMounted(true);
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
      if (Array.isArray(saved)) {
        setReadIds(saved.filter((x): x is string => typeof x === "string"));
      }
    } catch {
      // ignore storage errors
    }
    loadNotifications();
  }, [loadNotifications]);

  useEffect(() => {
    if (open) {
      loadNotifications();
    }
  }, [open, loadNotifications]);

  useEffect(() => {
    if (!open) return;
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

  const markAllAnnouncementsRead = () => {
    const all = Array.from(new Set([...readIds, ...items.map((i) => i.id)]));
    saveReadIds(all);
  };

  const markNoticeRead = async (noticeId: number) => {
    setNotices((prev) =>
      prev.map((n) => (n.id === noticeId ? { ...n, is_read: 1 } : n))
    );
    setNoticeUnreadCount((c) => Math.max(0, c - 1));
    try {
      await fetch("/api/notifications", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: noticeId }),
      });
    } catch {
      // ignore
    }
  };

  const markAllNoticesRead = async () => {
    setNotices((prev) => prev.map((n) => ({ ...n, is_read: 1 })));
    setNoticeUnreadCount(0);
    try {
      await fetch("/api/notifications", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ markAll: true }),
      });
    } catch {
      // ignore
    }
  };

  const handleNoticeClick = async (notice: InteractionNotice) => {
    if (notice.is_read === 0) {
      markNoticeRead(notice.id);
    }
    setOpen(false);
    const { href, momentId } = buildJumpUrl(notice);
    const normCurrent = pathname === "/" ? "/" : pathname.replace(/\/+$/, "");
    const targetBase = href.split("?")[0].split("#")[0];
    const normTarget = targetBase === "/" ? "/" : targetBase.replace(/\/+$/, "");

    if (normCurrent === normTarget && typeof window !== "undefined") {
      if (momentId) {
        window.dispatchEvent(new CustomEvent("babel:open-moment", { detail: { momentId } }));
      }
      if (notice.comment_id > 0) {
        window.location.hash = `comment-${notice.comment_id}`;
        window.dispatchEvent(new HashChangeEvent("hashchange"));
      }
      return;
    }

    router.push(href);
  };

  const annUnreadCount = mounted ? items.filter((i) => !readIds.includes(i.id)).length : 0;
  const totalUnread = annUnreadCount + noticeUnreadCount;

  return (
    <div className="relative" ref={boxRef}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        title="消息与公告收件箱"
        aria-label="消息与公告收件箱"
        aria-expanded={open}
        className="relative flex h-7 w-7 items-center justify-center rounded-full border border-white/40 bg-white/50 text-slate-600 shadow-sm backdrop-blur-md transition-all hover:border-indigo-400/60 hover:text-indigo-600 dark:border-white/10 dark:bg-slate-800/60 dark:text-slate-300 dark:hover:text-indigo-400"
      >
        <Mail size={13.5} strokeWidth={2.2} />
        {totalUnread > 0 && (
          <span className="absolute -right-0.5 -top-0.5 flex h-2.5 w-2.5">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-indigo-400 opacity-75" />
            <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-indigo-500 ring-1 ring-white dark:ring-slate-900" />
          </span>
        )}
      </button>

      {open && (
        <div className="fixed right-4 top-14 z-[130] w-[calc(100vw-2rem)] max-w-80 rounded-2xl border border-white/45 bg-white/92 p-4 text-left font-normal shadow-2xl backdrop-blur-xl dark:border-white/10 dark:bg-slate-900/95 sm:absolute sm:right-0 sm:top-full sm:mt-3">
          {/* 顶部页签切换（登录后展示 互动消息 + 维护公告） */}
          <div className="mb-3 flex items-center justify-between border-b border-slate-200/60 pb-2.5 dark:border-white/10 gap-2">
            {authenticated ? (
              <div className="flex items-center gap-1 bg-slate-100/80 dark:bg-slate-800/80 p-0.5 rounded-xl">
                <button
                  type="button"
                  onClick={() => setTab("notices")}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-black transition-all ${
                    tab === "notices"
                      ? "bg-indigo-500 text-white shadow-sm"
                      : "text-slate-500 dark:text-slate-400 hover:text-indigo-500"
                  }`}
                >
                  <Bell size={11} />
                  {t("互动", "Activity")}
                  {noticeUnreadCount > 0 && (
                    <span className={`px-1 rounded-full text-[9px] ${tab === "notices" ? "bg-white/25 text-white" : "bg-rose-500 text-white"}`}>
                      {noticeUnreadCount}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setTab("announcements")}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-black transition-all ${
                    tab === "announcements"
                      ? "bg-indigo-500 text-white shadow-sm"
                      : "text-slate-500 dark:text-slate-400 hover:text-indigo-500"
                  }`}
                >
                  <Sparkles size={11} />
                  {t("公告", "Notices")}
                  {annUnreadCount > 0 && (
                    <span className={`px-1 rounded-full text-[9px] ${tab === "announcements" ? "bg-white/25 text-white" : "bg-indigo-500 text-white"}`}>
                      {annUnreadCount}
                    </span>
                  )}
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-1.5">
                <Sparkles size={14} className="text-indigo-500 dark:text-indigo-400" />
                <span className="text-xs font-black tracking-wider text-slate-800 dark:text-white">
                  {t("维护公告收件箱", "Announcements")}
                </span>
                {annUnreadCount > 0 && (
                  <span className="rounded-full bg-indigo-500/15 px-1.5 py-0.5 text-[10px] font-bold text-indigo-600 dark:text-indigo-300">
                    {annUnreadCount} {t("未读", "unread")}
                  </span>
                )}
              </div>
            )}

            {((tab === "notices" && authenticated && noticeUnreadCount > 0) ||
              (tab === "announcements" && annUnreadCount > 0)) && (
              <button
                type="button"
                onClick={tab === "notices" ? markAllNoticesRead : markAllAnnouncementsRead}
                className="inline-flex items-center gap-1 text-[10px] font-bold text-slate-500 transition hover:text-indigo-600 dark:text-slate-400 dark:hover:text-indigo-300 shrink-0"
              >
                <CheckCheck size={12} />
                {t("全部已读", "Mark all read")}
              </button>
            )}
          </div>

          {authenticated && tab === "notices" ? (
            notices.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400 dark:text-slate-500">
                {t("暂无点赞或回复通知，快去评论区互动吧~", "No likes or replies yet.")}
              </div>
            ) : (
              <div className="max-h-[60dvh] space-y-2 overflow-y-auto pr-1 sm:max-h-80">
                {notices.map((notice) => {
                  const isUnread = notice.is_read === 0;
                  return (
                    <button
                      type="button"
                      key={notice.id}
                      onClick={() => handleNoticeClick(notice)}
                      className={`w-full text-left cursor-pointer rounded-xl border p-2.5 transition flex items-start gap-2.5 ${
                        isUnread
                          ? "border-indigo-400/45 bg-indigo-500/8 hover:bg-indigo-500/12 dark:border-indigo-400/35 dark:bg-indigo-500/12"
                          : "border-white/50 bg-white/45 hover:bg-white/70 dark:border-white/5 dark:bg-slate-800/45 dark:hover:bg-slate-800/70"
                      }`}
                    >
                      <img
                        src={notice.actor_avatar || "/avatar.jpg"}
                        onError={(e) => {
                          (e.currentTarget as HTMLImageElement).src = "/avatar.jpg";
                        }}
                        alt={notice.actor_username}
                        className="w-7 h-7 rounded-full object-cover shrink-0 mt-0.5"
                      />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-1.5 text-[11px]">
                          {notice.type === "system" ? (
                            <Megaphone size={11} className="text-amber-500 shrink-0" />
                          ) : notice.type === "like" ? (
                            <Heart size={11} className="text-rose-500 fill-rose-500 shrink-0" />
                          ) : (
                            <MessageCircle size={11} className="text-indigo-500 shrink-0" />
                          )}
                          <span className="font-bold text-slate-800 dark:text-slate-100 truncate">
                            {notice.type === "system" ? t("站长通知", "System Notice") : notice.actor_username}
                          </span>
                          <span className="text-slate-500 dark:text-slate-400 shrink-0">
                            {notice.type === "system"
                              ? t("向你发送了消息", "sent a message")
                              : notice.type === "like"
                              ? t("赞了你的评论", "liked your comment")
                              : t("回复了你", "replied to you")}
                          </span>
                          {isUnread && (
                            <span className="ml-auto h-1.5 w-1.5 shrink-0 rounded-full bg-rose-500" />
                          )}
                        </div>
                        {notice.excerpt && (
                          <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-300 line-clamp-2 break-words">
                            “{notice.excerpt}”
                          </p>
                        )}
                        <div className="mt-1 flex items-center justify-between text-[9px] text-slate-400">
                          <span>{formatPageLabel(notice.page_path)}</span>
                          <span className="font-mono">{notice.created_at?.slice(5, 16)}</span>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )
          ) : items.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-400 dark:text-slate-500">
              {t("收件箱空空如也，暂无维护公告", "No announcements right now.")}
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
