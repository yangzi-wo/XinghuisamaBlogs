"use client";

import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { Plus, Trash2, Pin, Save, Edit3, X, Sparkles } from "lucide-react";
import fallbackData from "../../data/announcements.json";

export interface AnnouncementItem {
  id: string;
  title: string;
  content: string;
  tag: string;
  pinned: boolean;
  createdAt: string;
}

const TAG_OPTIONS = ["维护", "更新", "通知"] as const;

function nowBeijingStr() {
  const now = new Date();
  const fmt = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  return fmt.format(now).replace("T", " ");
}

export default function AnnouncementSection({
  showToast,
}: {
  showToast: (msg: string, type?: "success" | "error" | "info" | "warning") => void;
}) {
  const [list, setList] = useState<AnnouncementItem[]>(
    Array.isArray(fallbackData) ? (fallbackData as AnnouncementItem[]) : []
  );
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [tag, setTag] = useState<string>("维护");
  const [pinned, setPinned] = useState(false);
  const [createdAt, setCreatedAt] = useState(nowBeijingStr());

  useEffect(() => {
    const load = async () => {
      try {
        const cfgRes = await fetch(`/backend_config.json?t=${Date.now()}`);
        const cfg = await cfgRes.json();
        const res = await fetch(`http://127.0.0.1:${cfg.api_port}/api/announcements/list`, {
          cache: "no-store",
        });
        const data = await res.json();
        if (data.success && Array.isArray(data.data)) {
          setList(data.data);
        }
      } catch {
        // fallback to static JSON
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);

  const persistList = async (nextList: AnnouncementItem[], successHint?: string) => {
    setSaving(true);
    try {
      const cfgRes = await fetch(`/backend_config.json?t=${Date.now()}`);
      const cfg = await cfgRes.json();
      const res = await fetch(`http://127.0.0.1:${cfg.api_port}/api/announcements/save`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ announcements: nextList }),
      });
      const data = await res.json();
      if (data.success) {
        setList(Array.isArray(data.data) ? data.data : nextList);
        showToast(successHint || data.message || "✅ 公告已保存！", "success");
        return true;
      } else {
        showToast(data.message || "保存失败", "error");
        return false;
      }
    } catch {
      showToast("无法连接到本地 Python 后端，请确认管理器后台已运行", "error");
      return false;
    } finally {
      setSaving(false);
    }
  };

  const resetForm = () => {
    setEditingId(null);
    setTitle("");
    setContent("");
    setTag("维护");
    setPinned(false);
    setCreatedAt(nowBeijingStr());
  };

  const handleSubmit = async () => {
    if (!title.trim() || !content.trim()) {
      showToast("请填写公告标题和正文内容", "warning");
      return;
    }
    const item: AnnouncementItem = {
      id: editingId || `ann_${Date.now()}`,
      title: title.trim(),
      content: content.trim(),
      tag: tag || "维护",
      pinned,
      createdAt: createdAt.trim() || nowBeijingStr(),
    };
    const nextList = editingId
      ? list.map((x) => (x.id === editingId ? item : x))
      : [item, ...list];

    const ok = await persistList(
      nextList,
      editingId ? "✅ 公告修改已保存并同步到本地网站目录！" : "🎉 新公告已投递并保存！"
    );
    if (ok) resetForm();
  };

  const handleEdit = (item: AnnouncementItem) => {
    setEditingId(item.id);
    setTitle(item.title);
    setContent(item.content);
    setTag(item.tag || "维护");
    setPinned(Boolean(item.pinned));
    setCreatedAt(item.createdAt || nowBeijingStr());
  };

  const handleTogglePin = async (item: AnnouncementItem) => {
    const nextList = list.map((x) => (x.id === item.id ? { ...x, pinned: !x.pinned } : x));
    await persistList(nextList, item.pinned ? "已取消置顶" : "📌 已置顶该公告");
  };

  const handleDelete = async (item: AnnouncementItem) => {
    if (!window.confirm(`确定删除公告「${item.title}」吗？`)) return;
    const nextList = list.filter((x) => x.id !== item.id);
    if (editingId === item.id) resetForm();
    await persistList(nextList, "🗑️ 公告已删除");
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -12 }}
      className="space-y-6"
    >
      {/* 编写 / 编辑公告卡片 */}
      <div className="rounded-3xl border border-white/50 bg-white/50 p-6 shadow-xl backdrop-blur-xl dark:border-slate-800/60 dark:bg-slate-900/50">
        <div className="mb-5 flex items-center justify-between">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-black text-slate-800 dark:text-white">
              <Sparkles size={18} className="text-indigo-500" />
              {editingId ? "编辑维护公告" : "撰写新维护公告"}
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              发布后会立即写入本地与前台数据文件，点击右上角「同步网站」即可推送到线上收件箱。
            </p>
          </div>
          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white/70 px-3 py-1.5 text-xs font-bold text-slate-600 transition hover:border-indigo-400 dark:border-white/10 dark:bg-slate-800/70 dark:text-slate-300"
            >
              <X size={13} />
              取消编辑
            </button>
          )}
        </div>

        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-bold text-slate-600 dark:text-slate-300">
                公告标题
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="例如：本周六凌晨评论服务维护通知"
                className="w-full rounded-xl border border-slate-200/80 bg-white/80 px-3.5 py-2.5 text-sm text-slate-800 outline-none transition focus:border-indigo-400 dark:border-white/15 dark:bg-slate-900/70 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-bold text-slate-600 dark:text-slate-300">
                发布时间
              </label>
              <input
                type="text"
                value={createdAt}
                onChange={(e) => setCreatedAt(e.target.value)}
                placeholder="YYYY-MM-DD HH:mm"
                className="w-full rounded-xl border border-slate-200/80 bg-white/80 px-3.5 py-2.5 font-mono text-sm text-slate-800 outline-none transition focus:border-indigo-400 dark:border-white/15 dark:bg-slate-900/70 dark:text-slate-100"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-slate-600 dark:text-slate-300">公告类型：</span>
              {TAG_OPTIONS.map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTag(t)}
                  className={`rounded-full border px-3 py-1 text-xs font-bold transition ${
                    tag === t
                      ? "border-indigo-400 bg-indigo-500 text-white shadow-sm"
                      : "border-white/40 bg-white/60 text-slate-600 hover:border-indigo-300 dark:border-white/10 dark:bg-slate-800/60 dark:text-slate-300"
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setPinned((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1 text-xs font-bold transition ${
                pinned
                  ? "border-rose-400/50 bg-rose-500/15 text-rose-600 dark:text-rose-300"
                  : "border-white/40 bg-white/60 text-slate-500 dark:border-white/10 dark:bg-slate-800/60 dark:text-slate-400"
              }`}
            >
              <Pin size={12} />
              {pinned ? "已设为置顶" : "设为置顶"}
            </button>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-bold text-slate-600 dark:text-slate-300">
              公告内容
            </label>
            <textarea
              rows={4}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="在这里输入维护时间、更新亮点或说明..."
              className="w-full resize-none rounded-xl border border-slate-200/80 bg-white/80 p-3.5 text-sm leading-relaxed text-slate-800 outline-none transition focus:border-indigo-400 dark:border-white/15 dark:bg-slate-900/70 dark:text-slate-100"
            />
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              disabled={saving}
              onClick={handleSubmit}
              className="inline-flex items-center gap-2 rounded-2xl bg-indigo-500 px-5 py-2.5 text-xs font-black text-white shadow-lg shadow-indigo-500/30 transition hover:bg-indigo-600 disabled:opacity-50"
            >
              {editingId ? <Save size={14} /> : <Plus size={14} />}
              {saving ? "正在保存..." : editingId ? "保存公告修改" : "投递至网站收件箱"}
            </button>
          </div>
        </div>
      </div>

      {/* 历史公告列表 */}
      <div className="rounded-3xl border border-white/50 bg-white/50 p-6 shadow-xl backdrop-blur-xl dark:border-slate-800/60 dark:bg-slate-900/50">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-sm font-black text-slate-800 dark:text-white">
            收件箱当前公告（{list.length}）
          </h3>
          {loading && <span className="text-xs text-slate-400">正在同步本机数据...</span>}
        </div>

        {list.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-slate-300/60 py-8 text-center text-xs text-slate-400 dark:border-white/10">
            当前暂无任何公告，在上方撰写第一条维护公告吧。
          </p>
        ) : (
          <div className="space-y-3">
            {list.map((item) => (
              <div
                key={item.id}
                className="flex flex-col justify-between gap-3 rounded-2xl border border-white/60 bg-white/60 p-4 transition hover:border-indigo-300/60 sm:flex-row sm:items-start dark:border-white/10 dark:bg-slate-800/60"
              >
                <div className="min-w-0 flex-1">
                  <div className="mb-1.5 flex flex-wrap items-center gap-2">
                    <span className="rounded-md bg-indigo-500/15 px-2 py-0.5 text-[10px] font-bold text-indigo-600 dark:text-indigo-300">
                      {item.tag || "维护"}
                    </span>
                    {item.pinned && (
                      <span className="inline-flex items-center gap-0.5 rounded-md bg-rose-500/15 px-2 py-0.5 text-[10px] font-bold text-rose-500 dark:text-rose-300">
                        <Pin size={10} />
                        置顶
                      </span>
                    )}
                    <span className="font-mono text-[11px] text-slate-400">{item.createdAt}</span>
                  </div>
                  <h4 className="text-sm font-bold text-slate-800 dark:text-white">{item.title}</h4>
                  <p className="mt-1 whitespace-pre-wrap text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                    {item.content}
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => handleTogglePin(item)}
                    className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white/70 px-2.5 py-1.5 text-[11px] font-bold text-slate-600 transition hover:border-indigo-300 dark:border-white/10 dark:bg-slate-900/60 dark:text-slate-300"
                  >
                    <Pin size={12} />
                    {item.pinned ? "取消置顶" : "置顶"}
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => handleEdit(item)}
                    className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white/70 px-2.5 py-1.5 text-[11px] font-bold text-slate-600 transition hover:border-indigo-300 dark:border-white/10 dark:bg-slate-900/60 dark:text-slate-300"
                  >
                    <Edit3 size={12} />
                    编辑
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => handleDelete(item)}
                    className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white/70 px-2.5 py-1.5 text-[11px] font-bold text-rose-500 transition hover:border-rose-400 dark:border-white/10 dark:bg-slate-900/60 dark:text-rose-400"
                  >
                    <Trash2 size={12} />
                    删除
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </motion.div>
  );
}
