"use client";

import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Mail, Pin, Plus, Save, Trash2 } from 'lucide-react';

type AnnouncementTag = '维护' | '更新' | '通知';

type AnnouncementItem = {
  id: string;
  title: string;
  content: string;
  tag: AnnouncementTag;
  pinned?: boolean;
  createdAt: string;
};

type Props = {
  showToast: (msg: string, type?: 'success' | 'error' | 'info' | 'warning') => void;
};

const TAGS: AnnouncementTag[] = ['维护', '更新', '通知'];

const formatNow = () => {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}.${pad(d.getMonth() + 1)}.${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

export default function AnnouncementSection({ showToast }: Props) {
  const [items, setItems] = useState<AnnouncementItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [tag, setTag] = useState<AnnouncementTag>('维护');
  const [pinned, setPinned] = useState(false);

  useEffect(() => {
    const load = async () => {
      try {
        const cfgRes = await fetch(`/backend_config.json?t=${Date.now()}`);
        const cfg = await cfgRes.json();
        const res = await fetch(`http://127.0.0.1:${cfg.api_port}/api/announcements`);
        const data = await res.json();
        if (data.success && Array.isArray(data.announcements)) {
          setItems(data.announcements);
        }
      } catch {
        showToast('读取维护公告失败，请确认本地后台已启动', 'error');
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [showToast]);

  const persist = async (nextItems: AnnouncementItem[], successMsg?: string) => {
    setSaving(true);
    try {
      const cfgRes = await fetch(`/backend_config.json?t=${Date.now()}`);
      const cfg = await cfgRes.json();
      const res = await fetch(`http://127.0.0.1:${cfg.api_port}/api/announcements`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ announcements: nextItems }),
      });
      const data = await res.json();
      if (data.success) {
        setItems(data.announcements || nextItems);
        showToast(successMsg || data.message || '✨ 维护公告已保存！', 'success');
      } else {
        showToast(data.message || '保存失败', 'error');
      }
    } catch (err: any) {
      showToast(`连接本地后台失败: ${err?.message || err}`, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handlePublish = async () => {
    const cleanTitle = title.trim();
    const cleanContent = content.trim();
    if (!cleanTitle || !cleanContent) {
      showToast('请填写公告标题和正文内容', 'warning');
      return;
    }
    const newItem: AnnouncementItem = {
      id: `ann_${Date.now()}`,
      title: cleanTitle,
      content: cleanContent,
      tag,
      pinned,
      createdAt: formatNow(),
    };
    const next = [newItem, ...items];
    await persist(next, '✅ 公告已保存至本地与网站目录！记得在顶部点击「同步网站」推送上线。');
    setTitle('');
    setContent('');
    setPinned(false);
  };

  const handleTogglePin = async (id: string) => {
    const next = items.map((item) =>
      item.id === id ? { ...item, pinned: !item.pinned } : item
    );
    await persist(next, '📌 置顶状态已更新');
  };

  const handleDelete = async (id: string) => {
    if (!window.confirm('确定删除这条维护公告吗？')) return;
    const next = items.filter((item) => item.id !== id);
    await persist(next, '🗑️ 公告已删除');
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -12 }}
      className="space-y-6"
    >
      <div className="bg-white/60 dark:bg-slate-800/60 backdrop-blur-xl rounded-3xl p-6 md:p-8 border border-white/50 dark:border-white/10 shadow-xl space-y-5">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-black text-slate-800 dark:text-white flex items-center gap-2">
              <Mail size={20} className="text-indigo-500" />
              网站维护公告
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              写好的公告会直接同步到网站顶部「收件箱」，点击右上角「同步网站」即可推送至线上。
            </p>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-[11px] font-black text-slate-500 dark:text-slate-400 mb-1.5">
              公告标题
            </label>
            <input
              type="text"
              maxLength={80}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="例如：本周六凌晨服务器维护通知"
              className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-white/80 dark:bg-slate-900/60 px-4 py-2.5 text-sm text-slate-800 dark:text-slate-100 outline-none focus:border-indigo-500"
            />
          </div>

          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <label className="block text-[11px] font-black text-slate-500 dark:text-slate-400 mb-1.5">
                公告分类
              </label>
              <div className="flex gap-2">
                {TAGS.map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setTag(t)}
                    className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition-all ${
                      tag === t
                        ? 'bg-indigo-500 text-white border-indigo-500 shadow-md shadow-indigo-500/25'
                        : 'bg-white/60 dark:bg-slate-900/50 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-white/10 hover:border-indigo-400'
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={() => setPinned((p) => !p)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border transition-all ${
                pinned
                  ? 'bg-amber-500/15 text-amber-600 dark:text-amber-300 border-amber-400/50'
                  : 'bg-white/60 dark:bg-slate-900/50 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-white/10'
              }`}
            >
              <Pin size={13} />
              {pinned ? '已置顶' : '置顶'}
            </button>
          </div>
        </div>

        <div>
          <label className="block text-[11px] font-black text-slate-500 dark:text-slate-400 mb-1.5">
            公告正文
          </label>
          <textarea
            rows={4}
            maxLength={2000}
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="输入要展示给访客的维护说明、更新内容或通知详情..."
            className="w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-white/80 dark:bg-slate-900/60 px-4 py-3 text-sm text-slate-800 dark:text-slate-100 outline-none focus:border-indigo-500 resize-y"
          />
        </div>

        <div className="flex justify-end">
          <button
            type="button"
            disabled={saving}
            onClick={handlePublish}
            className="inline-flex items-center gap-2 rounded-2xl bg-indigo-500 hover:bg-indigo-600 disabled:opacity-50 px-5 py-2.5 text-xs font-black text-white shadow-lg shadow-indigo-500/30 transition-all cursor-pointer"
          >
            {saving ? <Save size={14} className="animate-spin" /> : <Plus size={14} />}
            {saving ? '保存中...' : '发布到收件箱'}
          </button>
        </div>
      </div>

      <div className="bg-white/60 dark:bg-slate-800/60 backdrop-blur-xl rounded-3xl p-6 md:p-8 border border-white/50 dark:border-white/10 shadow-xl space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-black text-slate-700 dark:text-slate-200">
            已发布公告列表（{items.length}）
          </h3>
        </div>

        {loading ? (
          <p className="text-xs text-slate-400 py-6 text-center">正在加载公告列表...</p>
        ) : items.length === 0 ? (
          <p className="text-xs text-slate-400 py-6 text-center">还没有公告，在上方写第一条维护公告吧。</p>
        ) : (
          <div className="space-y-3">
            {items.map((item) => (
              <div
                key={item.id}
                className="rounded-2xl border border-white/50 dark:border-white/10 bg-white/60 dark:bg-slate-900/50 p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 mb-1.5">
                    <span className="rounded-md bg-indigo-500/15 px-2 py-0.5 text-[10px] font-bold text-indigo-600 dark:text-indigo-300">
                      {item.tag}
                    </span>
                    {item.pinned && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-500">
                        <Pin size={10} /> 置顶
                      </span>
                    )}
                    <span className="font-mono text-[10px] text-slate-400">{item.createdAt}</span>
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
                    onClick={() => handleTogglePin(item.id)}
                    className="inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-white/10 bg-white/70 dark:bg-slate-800/70 px-3 py-1.5 text-[11px] font-bold text-slate-600 dark:text-slate-300 hover:border-indigo-400 transition"
                  >
                    <Pin size={12} />
                    {item.pinned ? '取消置顶' : '置顶'}
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => handleDelete(item.id)}
                    className="inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-white/10 bg-white/70 dark:bg-slate-800/70 px-3 py-1.5 text-[11px] font-bold text-rose-500 hover:border-rose-400 transition"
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
