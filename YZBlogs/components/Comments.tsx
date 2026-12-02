"use client";

import { useEffect, useState, useCallback, useMemo } from "react";
import { usePathname } from "next/navigation";
import { Heart, MessageCircle, CornerDownRight, X } from "lucide-react";
import { getLevelTitle, openAuthModal, type AuthUser } from "./AuthWidget";
import { useLanguage } from "./LanguageProvider";

interface CommentItem {
  id: number;
  page_path: string;
  content: string;
  created_at: string;
  parent_id?: number | null;
  reply_to_user_id?: number | null;
  reply_to_username?: string | null;
  user_id: number;
  username: string;
  avatar_url: string;
  level: number;
  is_admin: number;
  like_count?: number;
  liked_by_me?: number | boolean;
}

export default function Comments({ targetPath }: { targetPath?: string } = {}) {
  const rawPathname = usePathname() || "/";
  const base = targetPath || rawPathname;
  const pagePath = base === "/" ? "/" : base.replace(/\/+$/, "");

  const [user, setUser] = useState<AuthUser | null>(null);
  const { t } = useLanguage();
  const [comments, setComments] = useState<CommentItem[]>([]);
  const [content, setContent] = useState("");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [statusMsg, setStatusMsg] = useState("");
  const [apiAvailable, setApiAvailable] = useState(true);

  // 回复状态
  const [replyTarget, setReplyTarget] = useState<CommentItem | null>(null);
  const [replyText, setReplyText] = useState("");
  const [replySubmitting, setReplySubmitting] = useState(false);
  const [replyError, setReplyError] = useState("");

  // 点赞防连点与高亮锚点
  const [likingIds, setLikingIds] = useState<Record<number, boolean>>({});
  const [highlightId, setHighlightId] = useState<number | null>(null);

  const fetchAll = useCallback(async () => {
    setLoading(true);
    try {
      const [sessRes, commRes] = await Promise.all([
        fetch("/api/session", { credentials: "same-origin" }),
        fetch(`/api/comments?path=${encodeURIComponent(pagePath)}`, { credentials: "same-origin" }),
      ]);

      if (!sessRes.ok || !commRes.ok) {
        setApiAvailable(false);
        return;
      }

      const sessData = await sessRes.json();
      const commData = await commRes.json();

      setUser(sessData.authenticated ? sessData.user : null);
      setComments(Array.isArray(commData.comments) ? commData.comments : []);
      setApiAvailable(true);
    } catch {
      setApiAvailable(false);
    } finally {
      setLoading(false);
    }
  }, [pagePath]);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  // 监听 URL Hash (#comment-123) 自动定位并脉冲高亮目标评论
  useEffect(() => {
    if (loading || comments.length === 0) return;

    const focusTargetFromHash = () => {
      const hash = typeof window !== "undefined" ? window.location.hash : "";
      const m = hash.match(/^#comment-(\d+)$/);
      if (!m) return;
      const cid = Number(m[1]);
      if (!comments.some((c) => c.id === cid)) return;

      const el = document.getElementById(`comment-${cid}`);
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
        setHighlightId(cid);
        setTimeout(() => {
          setHighlightId((curr) => (curr === cid ? null : curr));
        }, 2800);
      }
    };

    // 稍作延迟以确保 AnimatePresence 展开动画渲染完毕
    const timer = setTimeout(focusTargetFromHash, 180);
    window.addEventListener("hashchange", focusTargetFromHash);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("hashchange", focusTargetFromHash);
    };
  }, [loading, comments]);

  // 构建主楼 + 楼中楼树结构（主楼倒序，子回复正序）
  const { rootComments, repliesByRoot } = useMemo(() => {
    const commentIdSet = new Set(comments.map((c) => c.id));
    const roots: CommentItem[] = [];
    const repliesMap: Record<number, CommentItem[]> = {};

    for (const c of comments) {
      if (c.parent_id && commentIdSet.has(c.parent_id)) {
        if (!repliesMap[c.parent_id]) repliesMap[c.parent_id] = [];
        repliesMap[c.parent_id].push(c);
      } else {
        roots.push(c);
      }
    }

    for (const key of Object.keys(repliesMap)) {
      repliesMap[Number(key)].sort((a, b) => a.id - b.id);
    }

    return { rootComments: roots, repliesByRoot: repliesMap };
  }, [comments]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = content.trim();
    if (!trimmed || submitting) return;

    setSubmitting(true);
    setStatusMsg("");
    try {
      const res = await fetch("/api/comments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ path: pagePath, content: trimmed }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setStatusMsg(data.error || "发送失败，请稍后重试");
        return;
      }
      setComments((prev) => [data.comment, ...prev]);
      setContent("");
      setStatusMsg("评论发布成功！");
    } catch {
      setStatusMsg("网络请求失败");
    } finally {
      setSubmitting(false);
    }
  };

  const handleReplySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!replyTarget) return;
    const trimmed = replyText.trim();
    if (!trimmed || replySubmitting) return;

    setReplySubmitting(true);
    setReplyError("");
    try {
      const res = await fetch("/api/comments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          path: pagePath,
          content: trimmed,
          replyToCommentId: replyTarget.id,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setReplyError(data.error || "回复失败，请稍后重试");
        return;
      }
      setComments((prev) => [...prev, data.comment]);
      setReplyText("");
      setReplyTarget(null);
    } catch {
      setReplyError("网络请求失败");
    } finally {
      setReplySubmitting(false);
    }
  };

  const handleToggleLike = async (item: CommentItem) => {
    if (!user) {
      openAuthModal();
      return;
    }
    if (likingIds[item.id]) return;

    setLikingIds((prev) => ({ ...prev, [item.id]: true }));
    try {
      const res = await fetch("/api/comments/like", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ commentId: item.id }),
      });
      if (res.status === 401) {
        openAuthModal();
        return;
      }
      const data = await res.json();
      if (res.ok && data.ok) {
        setComments((prev) =>
          prev.map((c) =>
            c.id === item.id
              ? { ...c, liked_by_me: data.liked ? 1 : 0, like_count: Number(data.like_count || 0) }
              : c
          )
        );
      }
    } catch {
      // ignore
    } finally {
      setLikingIds((prev) => ({ ...prev, [item.id]: false }));
    }
  };

  const handleDelete = async (id: number) => {
    try {
      const res = await fetch(`/api/comments?id=${id}`, {
        method: "DELETE",
        credentials: "same-origin",
      });
      if (res.ok) {
        setComments((prev) => prev.filter((c) => c.id !== id && c.parent_id !== id));
        if (replyTarget?.id === id) setReplyTarget(null);
      }
    } catch {
      // ignore
    }
  };

  const renderCommentCard = (item: CommentItem, isReply = false) => {
    const liked = Boolean(item.liked_by_me);
    const likeCount = Number(item.like_count || 0);
    const isHighlighted = highlightId === item.id;
    const isReplyingThis = replyTarget?.id === item.id;

    return (
      <div
        id={`comment-${item.id}`}
        key={item.id}
        className={`rounded-2xl border transition-all duration-500 ${
          isReply
            ? "bg-white/35 dark:bg-slate-900/40 p-3 sm:p-3.5"
            : "bg-white/45 dark:bg-slate-800/45 backdrop-blur-md p-4"
        } ${
          isHighlighted
            ? "border-indigo-500 ring-2 ring-indigo-500/40 bg-indigo-50/70 dark:bg-indigo-950/40"
            : "border-white/40 dark:border-white/10"
        }`}
      >
        <div className="flex items-start gap-3">
          <img
            src={item.avatar_url || "/avatar.jpg"}
            onError={(e) => {
              (e.currentTarget as HTMLImageElement).src = "/avatar.jpg";
            }}
            alt={item.username}
            className={`${isReply ? "w-7 h-7" : "w-9 h-9"} rounded-full object-cover border border-white/40 shrink-0`}
          />
          <div className="flex-1 min-w-0">
            <div className="flex items-center justify-between gap-2 mb-1">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-sm font-bold text-slate-800 dark:text-slate-100">
                  {item.username}
                </span>
                {item.is_admin === 1 && (
                  <span className="px-1.5 py-0.5 text-[10px] font-bold rounded bg-rose-500/20 text-rose-500">
                    站长
                  </span>
                )}
                <span className="px-1.5 py-0.5 text-[10px] font-bold rounded bg-indigo-500/15 text-indigo-600 dark:text-indigo-400">
                  Lv.{item.level} {getLevelTitle(item.level)}
                </span>
                {isReply && item.reply_to_username && (
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    回复 <strong className="text-indigo-600 dark:text-indigo-400">@{item.reply_to_username}</strong>
                  </span>
                )}
              </div>
              <span className="text-[11px] text-slate-400 shrink-0">
                {item.created_at?.slice(0, 16)}
              </span>
            </div>

            <p className="text-sm text-slate-700 dark:text-slate-200 whitespace-pre-wrap break-words leading-relaxed">
              {item.content}
            </p>

            {/* 操作栏：点赞 + 回复 + 删除 */}
            <div className="mt-2.5 flex items-center gap-4 text-xs">
              <button
                type="button"
                disabled={Boolean(likingIds[item.id])}
                onClick={() => handleToggleLike(item)}
                className={`inline-flex items-center gap-1 font-bold transition-colors ${
                  liked
                    ? "text-rose-500"
                    : "text-slate-500 dark:text-slate-400 hover:text-rose-500"
                }`}
                title={user ? (liked ? "取消点赞" : "点赞") : "登录后点赞"}
              >
                <Heart size={13.5} className={liked ? "fill-rose-500" : ""} />
                <span>{likeCount > 0 ? likeCount : t("赞", "Like")}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  if (!user) {
                    openAuthModal();
                    return;
                  }
                  if (isReplyingThis) {
                    setReplyTarget(null);
                  } else {
                    setReplyTarget(item);
                    setReplyText("");
                    setReplyError("");
                  }
                }}
                className={`inline-flex items-center gap-1 font-bold transition-colors ${
                  isReplyingThis
                    ? "text-indigo-600 dark:text-indigo-400"
                    : "text-slate-500 dark:text-slate-400 hover:text-indigo-500"
                }`}
              >
                <MessageCircle size={13.5} />
                <span>{isReplyingThis ? t("收起", "Collapse") : t("回复", "Reply")}</span>
              </button>

              {user && (user.is_admin || user.id === item.user_id) && (
                <button
                  type="button"
                  onClick={() => handleDelete(item.id)}
                  className="ml-auto text-[11px] text-slate-400 hover:text-rose-500 transition-colors"
                >
                  {t("删除", "Delete")}
                </button>
              )}
            </div>

            {/* 内联回复框 */}
            {isReplyingThis && user && (
              <form onSubmit={handleReplySubmit} className="mt-3 pt-3 border-t border-slate-200/50 dark:border-white/10 space-y-2">
                <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                  <span>
                    正在回复 <strong className="text-indigo-600 dark:text-indigo-400">@{item.username}</strong>
                  </span>
                  <button
                    type="button"
                    onClick={() => setReplyTarget(null)}
                    className="p-0.5 text-slate-400 hover:text-slate-600"
                    aria-label="取消回复"
                  >
                    <X size={13} />
                  </button>
                </div>
                <textarea
                  rows={2}
                  maxLength={1000}
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  placeholder={`回复 @${item.username} ...`}
                  autoFocus
                  className="w-full rounded-xl bg-white/70 dark:bg-slate-800/70 border border-slate-200/70 dark:border-white/10 p-2.5 text-xs sm:text-sm text-slate-800 dark:text-slate-100 placeholder-slate-400 outline-none focus:ring-2 focus:ring-indigo-500/50 resize-none"
                />
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-rose-500 font-semibold">{replyError}</span>
                  <button
                    type="submit"
                    disabled={replySubmitting || !replyText.trim()}
                    className="px-3.5 py-1.5 rounded-lg text-xs font-bold bg-indigo-500 hover:bg-indigo-600 disabled:opacity-50 text-white transition-all"
                  >
                    {replySubmitting ? "发送中..." : "发送回复"}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="w-full mt-16 relative">
      <div className="absolute -top-10 left-1/2 -translate-x-1/2 w-3/4 h-32 bg-indigo-500/10 dark:bg-indigo-500/20 blur-3xl rounded-full pointer-events-none z-0" />

      <div className="relative z-10 pt-6 border-t border-slate-200/50 dark:border-slate-700/50">
        <div className="flex items-center justify-between mb-6">
          <h3 className="text-lg font-bold text-slate-800 dark:text-white flex items-center gap-2">
            <span>{t("评论与足迹", "Comments")}</span>
            <span className="px-2 py-0.5 text-xs rounded-full bg-indigo-500/15 text-indigo-600 dark:text-indigo-400">
              {comments.length}
            </span>
          </h3>
          {user && (
            <span className="text-xs text-slate-500 dark:text-slate-400">
              当前身份：<strong className="text-slate-700 dark:text-slate-200">{user.username}</strong> (Lv.{user.level})
            </span>
          )}
        </div>

        {!apiAvailable ? (
          <div className="rounded-2xl bg-white/30 dark:bg-slate-800/40 backdrop-blur-md border border-white/30 dark:border-white/10 p-6 text-center text-sm text-slate-500 dark:text-slate-400">
            本地纯前端预览模式下暂未连接 Cloudflare D1 接口，部署到线上后即可使用评论功能。
          </div>
        ) : (
          <>
            {user ? (
              <form onSubmit={handleSubmit} className="mb-8">
                <textarea
                  rows={3}
                  maxLength={1000}
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  placeholder={t("留下一段足迹或评论吧（支持纯文本，最多 1000 字）...", "Leave a comment (plain text, up to 1000 chars)...")}
                  className="w-full rounded-2xl bg-white/50 dark:bg-slate-800/50 backdrop-blur-md border border-white/40 dark:border-white/10 p-4 text-sm text-slate-800 dark:text-slate-100 placeholder-slate-400 outline-none focus:ring-2 focus:ring-indigo-500/60 transition-all resize-none"
                />
                <div className="flex items-center justify-between mt-3">
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    {statusMsg || `${content.length}/1000`}
                  </span>
                  <button
                    type="submit"
                    disabled={submitting || !content.trim()}
                    className="px-5 py-2 rounded-xl text-xs font-bold bg-indigo-500 hover:bg-indigo-600 disabled:opacity-50 text-white shadow-md shadow-indigo-500/25 transition-all"
                  >
                    {submitting ? t("发送中...", "Posting...") : t("发表评论", "Post Comment")}
                  </button>
                </div>
              </form>
            ) : (
              <div className="mb-8 rounded-2xl bg-white/40 dark:bg-slate-800/40 backdrop-blur-md border border-white/40 dark:border-white/10 p-6 flex flex-col sm:flex-row items-center justify-between gap-4">
                <p className="text-sm text-slate-600 dark:text-slate-300">
                  {t("使用邮箱验证码、Discord 或 GitHub 登录后即可发表评论、点赞与回复。", "Sign in with Email, Discord, or GitHub to comment, like, and reply.")}
                </p>
                <button
                  type="button"
                  onClick={() => openAuthModal()}
                  className="px-4 py-2 rounded-xl text-xs font-bold bg-indigo-500 hover:bg-indigo-600 text-white shadow-md shadow-indigo-500/25 transition-all whitespace-nowrap"
                >
                  {t("立即登录（邮箱 / Discord / GitHub）", "Sign In (Email / Discord / GitHub)")}
                </button>
              </div>
            )}

            {loading ? (
              <p className="text-center py-8 text-sm text-slate-400">正在加载评论...</p>
            ) : rootComments.length === 0 ? (
              <p className="text-center py-8 text-sm text-slate-500 dark:text-slate-400">
                还没有留言，来做第一个留下足迹的人吧！
              </p>
            ) : (
              <div className="space-y-4">
                {rootComments.map((rootItem) => {
                  const childReplies = repliesByRoot[rootItem.id] || [];
                  return (
                    <div key={rootItem.id} className="space-y-2">
                      {renderCommentCard(rootItem, false)}
                      {childReplies.length > 0 && (
                        <div className="pl-5 sm:pl-9 space-y-2 border-l-2 border-indigo-400/25 ml-4">
                          {childReplies.map((reply) => (
                            <div key={reply.id} className="relative">
                              <CornerDownRight
                                size={13}
                                className="absolute -left-4 top-4 text-indigo-400/60 hidden sm:block"
                              />
                              {renderCommentCard(reply, true)}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
