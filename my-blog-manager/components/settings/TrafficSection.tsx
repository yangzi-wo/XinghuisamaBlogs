"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  Ban,
  CheckCircle2,
  Eye,
  Globe2,
  Megaphone,
  Pencil,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  Users,
  X,
} from "lucide-react";
import { useToast } from "../ToastProvider";

interface DailyStat {
  date: string;
  pv: number;
  uv: number;
}

interface TopPageStat {
  path: string;
  pv: number;
}

interface GeoStat {
  country: string;
  region: string;
  city: string;
  uv: number;
}

interface UserItem {
  id: number;
  github_id: string;
  username: string;
  avatar_url: string;
  exp: number;
  level: number;
  checkin_streak: number;
  is_admin: number;
  is_banned: number;
  ban_reason: string;
  last_ip?: string;
  last_ip_country: string;
  last_ip_region: string;
  last_ip_city: string;
  last_login_at: string;
  created_at: string;
}

interface OverviewData {
  ok: boolean;
  today: string;
  summary: {
    today_pv: number;
    today_uv: number;
    total_pv: number;
    total_uv: number;
    total_users: number;
  };
  daily: DailyStat[];
  top_pages: TopPageStat[];
  geo: GeoStat[];
  users: UserItem[];
}

function parseProvider(githubId: string): { label: string; badgeClass: string } {
  if (githubId.startsWith("email:")) {
    return {
      label: "邮箱登录",
      badgeClass: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border-emerald-400/30",
    };
  }
  if (githubId.startsWith("discord:")) {
    return {
      label: "Discord",
      badgeClass: "bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 border-indigo-400/30",
    };
  }
  return {
    label: "GitHub",
    badgeClass: "bg-slate-500/15 text-slate-700 dark:text-slate-300 border-slate-400/30",
  };
}

function formatGeo(country?: string, region?: string, city?: string): string {
  const parts = [country, region, city].filter((x) => x && x.trim() && x !== "Unknown");
  return parts.length > 0 ? parts.join(" · ") : "未知归属";
}

export default function TrafficSection() {
  const { showToast } = useToast();
  const [apiBase, setApiBase] = useState<string>("");
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string>("");
  const [data, setData] = useState<OverviewData | null>(null);

  const [search, setSearch] = useState("");
  const [filterStatus, setFilterStatus] = useState<"all" | "active" | "banned">("all");

  // 通知弹窗状态
  const [notifyTarget, setNotifyTarget] = useState<{ userId: number | "all"; label: string } | null>(null);
  const [notifyMsg, setNotifyMsg] = useState("");
  const [notifyLink, setNotifyLink] = useState("/");
  const [submittingNotify, setSubmittingNotify] = useState(false);

  // 封禁弹窗状态
  const [banTarget, setBanTarget] = useState<UserItem | null>(null);
  const [banReason, setBanReason] = useState("");
  const [submittingBan, setSubmittingBan] = useState(false);

  // 改昵称弹窗状态
  const [renameTarget, setRenameTarget] = useState<UserItem | null>(null);
  const [newUsername, setNewUsername] = useState("");
  const [submittingRename, setSubmittingRename] = useState(false);

  const resolveApiBase = useCallback(async (): Promise<string> => {
    if (apiBase) return apiBase;
    try {
      const res = await fetch("/backend_config.json", { cache: "no-store" });
      if (res.ok) {
        const cfg = await res.json();
        if (cfg?.api_port) {
          const base = `http://127.0.0.1:${cfg.api_port}`;
          setApiBase(base);
          return base;
        }
      }
    } catch {
      // fallback
    }
    const fallback = "http://127.0.0.1:8000";
    setApiBase(fallback);
    return fallback;
  }, [apiBase]);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const base = await resolveApiBase();
      const res = await fetch(`${base}/api/analytics/overview`, { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json?.detail || json?.error || `HTTP ${res.status}`);
      }
      setData(json);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, [resolveApiBase]);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  const handleToggleBan = async (user: UserItem, banned: boolean, reason: string) => {
    setSubmittingBan(true);
    try {
      const base = await resolveApiBase();
      const res = await fetch(`${base}/api/analytics/ban`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: user.id, banned, reason }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json?.detail || json?.error || `HTTP ${res.status}`);
      }
      showToast(banned ? `已封禁用户 ${user.username}` : `已解封用户 ${user.username}`, "success");
      setBanTarget(null);
      setBanReason("");
      await loadOverview();
    } catch (err) {
      showToast(`操作失败: ${err instanceof Error ? err.message : String(err)}`, "error");
    } finally {
      setSubmittingBan(false);
    }
  };

  const handleSendNotify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!notifyTarget || !notifyMsg.trim()) return;
    setSubmittingNotify(true);
    try {
      const base = await resolveApiBase();
      const res = await fetch(`${base}/api/analytics/notify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: notifyTarget.userId,
          message: notifyMsg.trim(),
          linkPath: notifyLink.trim() || "/",
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json?.detail || json?.error || `HTTP ${res.status}`);
      }
      showToast(`通知已发送（覆盖 ${json.sentCount ?? 1} 位用户）`, "success");
      setNotifyTarget(null);
      setNotifyMsg("");
      setNotifyLink("/");
    } catch (err) {
      showToast(`发送失败: ${err instanceof Error ? err.message : String(err)}`, "error");
    } finally {
      setSubmittingNotify(false);
    }
  };

  const handleRenameUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renameTarget || !newUsername.trim()) return;
    setSubmittingRename(true);
    try {
      const base = await resolveApiBase();
      const res = await fetch(`${base}/api/analytics/rename`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: renameTarget.id,
          username: newUsername.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json?.detail || json?.error || `HTTP ${res.status}`);
      }
      showToast(`已将用户昵称修改为 ${json.username || newUsername.trim()}`, "success");
      setRenameTarget(null);
      setNewUsername("");
      await loadOverview();
    } catch (err) {
      showToast(`修改昵称失败: ${err instanceof Error ? err.message : String(err)}`, "error");
    } finally {
      setSubmittingRename(false);
    }
  };

  const filteredUsers = useMemo(() => {
    if (!data?.users) return [];
    const q = search.trim().toLowerCase();
    return data.users.filter((u) => {
      if (filterStatus === "active" && u.is_banned === 1) return false;
      if (filterStatus === "banned" && u.is_banned !== 1) return false;
      if (!q) return true;
      const geo = formatGeo(u.last_ip_country, u.last_ip_region, u.last_ip_city).toLowerCase();
      return (
        u.username.toLowerCase().includes(q) ||
        u.github_id.toLowerCase().includes(q) ||
        (u.last_ip || "").toLowerCase().includes(q) ||
        geo.includes(q)
      );
    });
  }, [data, search, filterStatus]);

  const maxDailyPv = useMemo(() => {
    if (!data?.daily?.length) return 1;
    return Math.max(1, ...data.daily.map((d) => d.pv));
  }, [data]);

  const bannedCount = useMemo(() => {
    return (data?.users || []).filter((u) => u.is_banned === 1).length;
  }, [data]);

  return (
    <div className="space-y-6">
      {/* 顶部标题与操作栏 */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-white/50 bg-white/60 p-5 shadow-sm backdrop-blur-xl dark:border-white/10 dark:bg-slate-900/60">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-black tracking-tight text-slate-900 dark:text-white">
            <Activity className="text-indigo-500" size={22} />
            网站流量与用户管控
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            实时读取云端 Cloudflare D1 流量统计、访客归属地与 IP、支持修改用户昵称、封禁控制与站内信直达。
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setNotifyTarget({ userId: "all", label: "全体活跃用户" })}
            className="flex items-center gap-1.5 rounded-xl bg-amber-500 px-3.5 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-amber-600"
          >
            <Megaphone size={14} />
            群发站长通知
          </button>
          <button
            type="button"
            onClick={loadOverview}
            disabled={loading}
            className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white/80 px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-sm backdrop-blur transition hover:bg-white disabled:opacity-50 dark:border-white/10 dark:bg-slate-800/80 dark:text-slate-200"
          >
            <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
            刷新数据
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-2xl border border-rose-300/60 bg-rose-50/80 p-4 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-200">
          <div className="font-bold">加载云端统计失败</div>
          <div className="mt-1 font-mono break-all">{error}</div>
        </div>
      )}

      {/* KPI 卡片 */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-white/50 bg-white/70 p-4 shadow-sm backdrop-blur-md dark:border-white/10 dark:bg-slate-900/60">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>今日浏览量 (PV)</span>
            <Eye size={16} className="text-indigo-500" />
          </div>
          <div className="mt-2 text-2xl font-black text-slate-900 dark:text-white">
            {data?.summary.today_pv ?? "—"}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            今日独立访客 UV：<span className="font-bold text-indigo-600 dark:text-indigo-400">{data?.summary.today_uv ?? 0}</span>
          </div>
        </div>

        <div className="rounded-2xl border border-white/50 bg-white/70 p-4 shadow-sm backdrop-blur-md dark:border-white/10 dark:bg-slate-900/60">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>累计总浏览 (Total PV)</span>
            <Activity size={16} className="text-emerald-500" />
          </div>
          <div className="mt-2 text-2xl font-black text-slate-900 dark:text-white">
            {data?.summary.total_pv ?? "—"}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            累计独立访客 UV：<span className="font-bold text-emerald-600 dark:text-emerald-400">{data?.summary.total_uv ?? 0}</span>
          </div>
        </div>

        <div className="rounded-2xl border border-white/50 bg-white/70 p-4 shadow-sm backdrop-blur-md dark:border-white/10 dark:bg-slate-900/60">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>已注册/登录用户</span>
            <Users size={16} className="text-sky-500" />
          </div>
          <div className="mt-2 text-2xl font-black text-slate-900 dark:text-white">
            {data?.summary.total_users ?? "—"}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            当前已封禁账号：<span className="font-bold text-rose-500">{bannedCount}</span>
          </div>
        </div>

        <div className="rounded-2xl border border-white/50 bg-white/70 p-4 shadow-sm backdrop-blur-md dark:border-white/10 dark:bg-slate-900/60">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>访客归属地覆盖</span>
            <Globe2 size={16} className="text-amber-500" />
          </div>
          <div className="mt-2 text-2xl font-black text-slate-900 dark:text-white">
            {data?.geo?.length ?? "—"}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            统计日期：{data?.today ?? "—"}
          </div>
        </div>
      </div>

      {/* 趋势图 + 热门页面 + 归属地 */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="rounded-2xl border border-white/50 bg-white/70 p-5 shadow-sm backdrop-blur-md dark:border-white/10 dark:bg-slate-900/60 lg:col-span-2">
          <div className="mb-4 flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-800 dark:text-slate-100">
              近 14 日流量趋势 (PV / UV)
            </h3>
            <div className="flex items-center gap-3 text-[11px] text-slate-500">
              <span className="flex items-center gap-1">
                <span className="inline-block h-2.5 w-2.5 rounded-sm bg-indigo-500" /> PV
              </span>
              <span className="flex items-center gap-1">
                <span className="inline-block h-2.5 w-2.5 rounded-sm bg-emerald-400" /> UV
              </span>
            </div>
          </div>
          {!data?.daily?.length ? (
            <div className="flex h-44 items-center justify-center text-xs text-slate-400">
              暂无近 14 日访问记录，前台访问后将自动记录
            </div>
          ) : (
            <div className="flex h-44 items-end gap-2 overflow-x-auto pb-1">
              {data.daily.map((d) => {
                const pvHeight = Math.max(8, Math.round((d.pv / maxDailyPv) * 100));
                const uvHeight = Math.max(6, Math.round((d.uv / maxDailyPv) * 100));
                return (
                  <div
                    key={d.date}
                    title={`${d.date} | PV: ${d.pv}, UV: ${d.uv}`}
                    className="flex min-w-[32px] flex-1 flex-col items-center gap-1.5"
                  >
                    <div className="flex h-32 w-full items-end justify-center gap-1">
                      <div
                        className="w-2.5 rounded-t bg-indigo-500/85 transition-all"
                        style={{ height: `${pvHeight}%` }}
                      />
                      <div
                        className="w-2.5 rounded-t bg-emerald-400/85 transition-all"
                        style={{ height: `${uvHeight}%` }}
                      />
                    </div>
                    <span className="text-[10px] font-mono text-slate-400">
                      {d.date.slice(5)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="flex flex-col gap-4">
          <div className="rounded-2xl border border-white/50 bg-white/70 p-4 shadow-sm backdrop-blur-md dark:border-white/10 dark:bg-slate-900/60">
            <h3 className="mb-3 text-sm font-bold text-slate-800 dark:text-slate-100">热门页面排行</h3>
            <div className="max-h-36 space-y-2 overflow-y-auto pr-1 text-xs">
              {!data?.top_pages?.length ? (
                <div className="text-slate-400">暂无页面记录</div>
              ) : (
                data.top_pages.map((p) => (
                  <div key={p.path} className="flex items-center justify-between gap-2">
                    <span className="truncate font-mono text-slate-700 dark:text-slate-200">
                      {p.path}
                    </span>
                    <span className="shrink-0 rounded-md bg-indigo-500/10 px-2 py-0.5 font-mono text-[11px] font-bold text-indigo-600 dark:text-indigo-300">
                      {p.pv} PV
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="rounded-2xl border border-white/50 bg-white/70 p-4 shadow-sm backdrop-blur-md dark:border-white/10 dark:bg-slate-900/60">
            <h3 className="mb-3 text-sm font-bold text-slate-800 dark:text-slate-100">访客归属地 Top</h3>
            <div className="max-h-36 space-y-2 overflow-y-auto pr-1 text-xs">
              {!data?.geo?.length ? (
                <div className="text-slate-400">暂无地理归属记录</div>
              ) : (
                data.geo.map((g, idx) => (
                  <div key={`${g.country}-${g.region}-${g.city}-${idx}`} className="flex items-center justify-between gap-2">
                    <span className="truncate text-slate-700 dark:text-slate-200">
                      {formatGeo(g.country, g.region, g.city)}
                    </span>
                    <span className="shrink-0 rounded-md bg-emerald-500/10 px-2 py-0.5 font-mono text-[11px] font-bold text-emerald-600 dark:text-emerald-300">
                      {g.uv} UV
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>

      {/* 用户列表与管控 */}
      <div className="rounded-2xl border border-white/50 bg-white/75 p-5 shadow-sm backdrop-blur-md dark:border-white/10 dark:bg-slate-900/65">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h3 className="flex items-center gap-2 text-base font-bold text-slate-900 dark:text-white">
            <Users size={18} className="text-indigo-500" />
            已登录用户与归属管控 ({filteredUsers.length})
          </h3>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="搜索用户名 / IP / 归属地..."
                className="w-56 rounded-xl border border-slate-200 bg-white/80 py-1.5 pl-8 pr-3 text-xs text-slate-800 outline-none focus:border-indigo-400 dark:border-white/10 dark:bg-slate-800/80 dark:text-slate-100"
              />
            </div>
            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value as "all" | "active" | "banned")}
              className="rounded-xl border border-slate-200 bg-white/80 px-3 py-1.5 text-xs text-slate-700 outline-none focus:border-indigo-400 dark:border-white/10 dark:bg-slate-800/80 dark:text-slate-200"
            >
              <option value="all">全部状态</option>
              <option value="active">正常活跃</option>
              <option value="banned">已封禁</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[860px] text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200/70 text-[11px] text-slate-500 dark:border-white/10 dark:text-slate-400">
                <th className="py-2.5 pr-3 font-semibold">用户</th>
                <th className="py-2.5 pr-3 font-semibold">登录来源</th>
                <th className="py-2.5 pr-3 font-semibold">等级 / EXP</th>
                <th className="py-2.5 pr-3 font-semibold">最近归属地 &amp; IP</th>
                <th className="py-2.5 pr-3 font-semibold">最后登录时间</th>
                <th className="py-2.5 pr-3 font-semibold">状态</th>
                <th className="py-2.5 text-right font-semibold">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/50 dark:divide-white/5">
              {filteredUsers.map((u) => {
                const provider = parseProvider(u.github_id || "");
                const isBanned = u.is_banned === 1;
                return (
                  <tr key={u.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40">
                    <td className="py-3 pr-3">
                      <div className="flex items-center gap-2.5">
                        <img
                          src={u.avatar_url || "/avatar.jpg"}
                          onError={(e) => {
                            (e.currentTarget as HTMLImageElement).src = "/avatar.jpg";
                          }}
                          alt={u.username}
                          className="h-8 w-8 rounded-full object-cover border border-white/40"
                        />
                        <div>
                          <div className="flex items-center gap-1.5 font-bold text-slate-800 dark:text-slate-100">
                            {u.username}
                            {u.is_admin === 1 && (
                              <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-bold text-amber-600 dark:text-amber-300">
                                站长
                              </span>
                            )}
                          </div>
                          <div className="font-mono text-[10px] text-slate-400">#{u.id}</div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 pr-3">
                      <span className={`inline-block rounded-md border px-2 py-0.5 text-[10px] font-semibold ${provider.badgeClass}`}>
                        {provider.label}
                      </span>
                    </td>
                    <td className="py-3 pr-3 font-mono text-slate-700 dark:text-slate-200">
                      Lv.{u.level} <span className="text-slate-400">({u.exp})</span>
                    </td>
                    <td className="py-3 pr-3">
                      <div className="text-slate-700 dark:text-slate-200">
                        {formatGeo(u.last_ip_country, u.last_ip_region, u.last_ip_city)}
                      </div>
                      <div className="mt-0.5 font-mono text-[10px] text-slate-400">
                        {u.last_ip ? u.last_ip : "暂无 IP 记录"}
                      </div>
                    </td>
                    <td className="py-3 pr-3 font-mono text-[11px] text-slate-500">
                      {u.last_login_at ? u.last_login_at.slice(0, 16).replace("T", " ") : u.created_at?.slice(0, 16)}
                    </td>
                    <td className="py-3 pr-3">
                      {isBanned ? (
                        <span
                          title={u.ban_reason || "已封禁"}
                          className="inline-flex items-center gap-1 rounded-full bg-rose-500/15 px-2.5 py-0.5 text-[11px] font-bold text-rose-600 dark:text-rose-300"
                        >
                          <ShieldAlert size={11} />
                          已封禁
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-600 dark:text-emerald-300">
                          <CheckCircle2 size={11} />
                          正常
                        </span>
                      )}
                    </td>
                    <td className="py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setRenameTarget(u);
                            setNewUsername(u.username);
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-sky-300/60 bg-sky-500/10 px-2.5 py-1 text-[11px] font-semibold text-sky-600 transition hover:bg-sky-500/20 dark:border-sky-400/30 dark:text-sky-300"
                        >
                          <Pencil size={11} />
                          改昵称
                        </button>
                        <button
                          type="button"
                          onClick={() => setNotifyTarget({ userId: u.id, label: u.username })}
                          className="inline-flex items-center gap-1 rounded-lg border border-indigo-300/60 bg-indigo-500/10 px-2.5 py-1 text-[11px] font-semibold text-indigo-600 transition hover:bg-indigo-500/20 dark:border-indigo-400/30 dark:text-indigo-300"
                        >
                          <Send size={11} />
                          发通知
                        </button>
                        {u.is_admin !== 1 && (
                          isBanned ? (
                            <button
                              type="button"
                              disabled={submittingBan}
                              onClick={() => handleToggleBan(u, false, "")}
                              className="inline-flex items-center gap-1 rounded-lg border border-emerald-300/60 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-semibold text-emerald-600 transition hover:bg-emerald-500/20 dark:border-emerald-400/30 dark:text-emerald-300"
                            >
                              <ShieldCheck size={11} />
                              解封
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setBanTarget(u);
                                setBanReason("");
                              }}
                              className="inline-flex items-center gap-1 rounded-lg border border-rose-300/60 bg-rose-500/10 px-2.5 py-1 text-[11px] font-semibold text-rose-600 transition hover:bg-rose-500/20 dark:border-rose-400/30 dark:text-rose-300"
                            >
                              <Ban size={11} />
                              封禁
                            </button>
                          )
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filteredUsers.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-400">
                    {loading ? "正在加载云端用户数据..." : "没有符合筛选条件的用户"}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* 修改用户昵称弹窗 */}
      {renameTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <form
            onSubmit={handleRenameUser}
            className="w-full max-w-md rounded-2xl border border-white/20 bg-white p-5 shadow-2xl dark:bg-slate-900"
          >
            <div className="mb-3 flex items-center justify-between">
              <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                <Pencil size={15} className="text-sky-500" />
                修改用户昵称：{renameTarget.username}
              </h3>
              <button
                type="button"
                onClick={() => setRenameTarget(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X size={16} />
              </button>
            </div>
            <div className="space-y-2 text-xs">
              <label className="block font-semibold text-slate-600 dark:text-slate-300">
                新昵称（最多 32 个字符，修改后云端评论与个人资料将同步显示）
              </label>
              <input
                required
                maxLength={32}
                type="text"
                value={newUsername}
                onChange={(e) => setNewUsername(e.target.value)}
                placeholder="输入新的用户昵称..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-800 outline-none focus:border-sky-400 dark:border-white/10 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRenameTarget(null)}
                className="rounded-xl px-3.5 py-2 text-xs font-semibold text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                取消
              </button>
              <button
                type="submit"
                disabled={submittingRename}
                className="rounded-xl bg-sky-600 px-4 py-2 text-xs font-bold text-white shadow hover:bg-sky-700 disabled:opacity-50"
              >
                {submittingRename ? "保存中..." : "确认修改"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* 发送通知弹窗 */}
      {notifyTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <form
            onSubmit={handleSendNotify}
            className="w-full max-w-md rounded-2xl border border-white/20 bg-white p-5 shadow-2xl dark:bg-slate-900"
          >
            <div className="mb-3 flex items-center justify-between">
              <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                <Megaphone size={16} className="text-amber-500" />
                发送站长通知 → {notifyTarget.label}
              </h3>
              <button
                type="button"
                onClick={() => setNotifyTarget(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X size={16} />
              </button>
            </div>
            <div className="space-y-3 text-xs">
              <div>
                <label className="mb-1 block font-semibold text-slate-600 dark:text-slate-300">
                  通知内容（将推送至对方右上角收件箱）
                </label>
                <textarea
                  required
                  rows={4}
                  value={notifyMsg}
                  onChange={(e) => setNotifyMsg(e.target.value)}
                  placeholder="例如：你的评论非常精彩，或者请注意遵守社区规范..."
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 p-2.5 text-slate-800 outline-none focus:border-indigo-400 dark:border-white/10 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold text-slate-600 dark:text-slate-300">
                  点击跳转路径（可选，默认 /）
                </label>
                <input
                  type="text"
                  value={notifyLink}
                  onChange={(e) => setNotifyLink(e.target.value)}
                  placeholder="/ 或 /moments 或 /posts/xxx"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-slate-800 outline-none focus:border-indigo-400 dark:border-white/10 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setNotifyTarget(null)}
                className="rounded-xl px-3.5 py-2 text-xs font-semibold text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                取消
              </button>
              <button
                type="submit"
                disabled={submittingNotify}
                className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white shadow hover:bg-indigo-700 disabled:opacity-50"
              >
                {submittingNotify ? "发送中..." : "立即发送"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* 封禁确认弹窗 */}
      {banTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-rose-300/40 bg-white p-5 shadow-2xl dark:bg-slate-900">
            <div className="mb-2 flex items-center justify-between">
              <h3 className="flex items-center gap-2 text-sm font-bold text-rose-600 dark:text-rose-400">
                <ShieldAlert size={16} />
                封禁用户：{banTarget.username}
              </h3>
              <button
                type="button"
                onClick={() => setBanTarget(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X size={16} />
              </button>
            </div>
            <p className="mb-3 text-xs text-slate-500 dark:text-slate-400">
              封禁后该用户的现有会话（Sessions）将立即在云端失效，且无法通过 GitHub / Discord / 邮箱重新登录。
            </p>
            <input
              type="text"
              value={banReason}
              onChange={(e) => setBanReason(e.target.value)}
              placeholder="封禁原因（可选，例如：恶意刷屏 / 违规发言）"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-800 outline-none focus:border-rose-400 dark:border-white/10 dark:bg-slate-800 dark:text-slate-100"
            />
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setBanTarget(null)}
                className="rounded-xl px-3.5 py-2 text-xs font-semibold text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                取消
              </button>
              <button
                type="button"
                disabled={submittingBan}
                onClick={() => handleToggleBan(banTarget, true, banReason)}
                className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white shadow hover:bg-rose-700 disabled:opacity-50"
              >
                {submittingBan ? "处理中..." : "确认封禁"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
