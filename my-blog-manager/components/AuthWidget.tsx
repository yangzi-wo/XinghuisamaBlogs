"use client";

import { useEffect, useState, useRef } from "react";
import { createPortal } from "react-dom";
import { usePathname } from "next/navigation";
import { Mail, LogIn, LogOut } from "lucide-react";
import { useLanguage } from "./LanguageProvider";

export interface AuthUser {
  id: number;
  username: string;
  avatar_url: string;
  exp: number;
  level: number;
  level_title?: string;
  checkin_streak?: number;
  next_level_exp: number | null;
  checked_in_today: boolean;
  is_admin: boolean;
}

export const LEVEL_TABLE = [
  { level: 1, title: "敬啟", total: 0, nextNeed: "80" },
  { level: 2, title: "花水電車", total: 80, nextNeed: "320" },
  { level: 3, title: "狼少年", total: 400, nextNeed: "720" },
  { level: 4, title: "花降", total: 1120, nextNeed: "1280" },
  { level: 5, title: "花青綠", total: 2400, nextNeed: "2000" },
  { level: 6, title: "四瓣", total: 4400, nextNeed: "2880" },
  { level: 7, title: "茜雲", total: 7280, nextNeed: "3920" },
  { level: 8, title: "苦夏临风", total: 11200, nextNeed: "5120" },
  { level: 9, title: "繁春倚水", total: 16320, nextNeed: "6480" },
  { level: 10, title: "風華鳥月", total: 22800, nextNeed: "已满级" },
];

export function getLevelTitle(level: number): string {
  return LEVEL_TABLE[Math.max(1, Math.min(10, level)) - 1]?.title || "敬啟";
}

let activeModalOpener: (() => void) | null = null;

export function openAuthModal() {
  if (activeModalOpener) {
    activeModalOpener();
    return;
  }
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("babel:open-auth-modal"));
  }
}

export default function AuthWidget() {
  const pathname = usePathname() || "/";
  const { t } = useLanguage();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [oauthConfigured, setOauthConfigured] = useState(true);
  const [discordConfigured, setDiscordConfigured] = useState(false);
  const [emailConfigured, setEmailConfigured] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [open, setOpen] = useState(false);
  const [showRules, setShowRules] = useState(false);
  const [showLoginModal, setShowLoginModal] = useState(false);
  const [checkinMsg, setCheckinMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  // 邮箱验证码登录表单状态
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [nickname, setNickname] = useState("");
  const [cooldown, setCooldown] = useState(0);
  const [sendingCode, setSendingCode] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [authError, setAuthError] = useState("");
  const [authInfo, setAuthInfo] = useState("");

  const loadSession = async () => {
    try {
      const res = await fetch("/api/session", { credentials: "same-origin" });
      if (!res.ok) {
        setLoaded(true);
        return;
      }
      const data = await res.json();
      setOauthConfigured(Boolean(data.oauth_configured));
      setDiscordConfigured(Boolean(data.discord_configured));
      if (typeof data.email_configured === "boolean") {
        setEmailConfigured(data.email_configured);
      }
      setUser(data.authenticated ? data.user : null);
    } catch {
      // Static local dev without Pages Functions
    } finally {
      setLoaded(true);
    }
  };

  useEffect(() => {
    loadSession();
  }, [pathname]);

  useEffect(() => {
    const opener = () => {
      setAuthError("");
      setAuthInfo("");
      setShowLoginModal(true);
    };
    // 页面可能同时挂载多个 AuthWidget（如 PC 顶栏与手机端顶栏），仅由首个实例响应全局弹窗，避免弹出双层遮罩
    if (!activeModalOpener) {
      activeModalOpener = opener;
      window.addEventListener("babel:open-auth-modal", opener);
    }
    return () => {
      if (activeModalOpener === opener) {
        activeModalOpener = null;
        window.removeEventListener("babel:open-auth-modal", opener);
      }
    };
  }, []);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setInterval(() => {
      setCooldown((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldown]);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  const handleSendCode = async () => {
    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail) {
      setAuthError("请先输入你的邮箱地址");
      return;
    }
    if (sendingCode || cooldown > 0) return;

    setSendingCode(true);
    setAuthError("");
    setAuthInfo("");
    try {
      const res = await fetch("/api/auth/email/send", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: trimmedEmail }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setAuthError(data.error || "发送验证码失败，请稍后重试");
      } else {
        setCooldown(Number(data.cooldown) || 60);
        setAuthInfo(data.message || "验证码已发送，请查收邮箱（含垃圾箱）");
      }
    } catch {
      setAuthError("网络异常，当前环境可能暂未连接云端登录接口");
    } finally {
      setSendingCode(false);
    }
  };

  const handleEmailVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedEmail = email.trim().toLowerCase();
    const trimmedCode = code.trim();
    if (!trimmedEmail) {
      setAuthError("请输入邮箱地址");
      return;
    }
    if (!/^\d{6}$/.test(trimmedCode)) {
      setAuthError("请输入邮件中的 6 位数字验证码");
      return;
    }
    if (verifying) return;

    setVerifying(true);
    setAuthError("");
    setAuthInfo("");
    try {
      const res = await fetch("/api/auth/email/verify", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: trimmedEmail,
          code: trimmedCode,
          nickname: nickname.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setAuthError(data.error || "验证失败，请检查验证码");
      } else {
        setShowLoginModal(false);
        window.location.reload();
      }
    } catch {
      setAuthError("网络请求失败，请稍后重试");
    } finally {
      setVerifying(false);
    }
  };

  const handleCheckin = async () => {
    if (busy) return;
    setBusy(true);
    setCheckinMsg("");
    try {
      const res = await fetch("/api/checkin", { method: "POST", credentials: "same-origin" });
      const data = await res.json();
      setCheckinMsg(data.message || (data.success ? "签到成功！" : "签到失败"));
      if (typeof data.exp === "number" && typeof data.level === "number") {
        setUser((prev) =>
          prev
            ? {
                ...prev,
                exp: data.exp,
                level: data.level,
                level_title: data.level_title ?? getLevelTitle(data.level),
                checkin_streak: data.checkin_streak ?? prev.checkin_streak,
                next_level_exp: data.next_level_exp ?? null,
                checked_in_today: true,
              }
            : null
        );
      }
    } catch {
      setCheckinMsg("网络请求失败");
    } finally {
      setBusy(false);
    }
  };

  const handleLogout = async () => {
    setBusy(true);
    try {
      await fetch("/api/auth/logout", { method: "POST", credentials: "same-origin" });
      setUser(null);
      setOpen(false);
      window.location.reload();
    } finally {
      setBusy(false);
    }
  };

  if (!loaded) {
    return <div className="w-20 h-8 rounded-full bg-white/20 dark:bg-slate-800/40 animate-pulse" />;
  }

  if (!user) {
    const githubLoginHref = `/api/auth/github/start?redirect=${encodeURIComponent(pathname)}`;
    const discordLoginHref = `/api/auth/discord/start?redirect=${encodeURIComponent(pathname)}`;
    return (
      <>
        <button
          type="button"
          onClick={() => {
            setAuthError("");
            setAuthInfo("");
            setShowLoginModal(true);
          }}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-bold bg-indigo-500/90 hover:bg-indigo-600 text-white shadow-md shadow-indigo-500/20 transition-all"
        >
          <LogIn size={13} />
          {t("登录", "Sign In")}
        </button>

        {showLoginModal && typeof document !== "undefined" && createPortal(
          <div
            className="fixed inset-0 z-[220] flex items-center justify-center p-4 bg-slate-900/55 backdrop-blur-md"
            onClick={() => setShowLoginModal(false)}
          >
            <div
              className="w-full max-w-md rounded-3xl bg-white/90 dark:bg-slate-900/92 backdrop-blur-xl border border-white/50 dark:border-white/10 shadow-2xl p-6 text-slate-800 dark:text-slate-100 space-y-5"
              onClick={(e) => e.stopPropagation()}
            >
              {/* 顶部标题 */}
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-lg font-black tracking-tight text-slate-900 dark:text-white">
                    {t("登录星轨与巴别塔", "Sign in to Babel Tower")}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {t("登录后即可发表评论、每日签到领经验升级称号", "Sign in to comment, check in daily, and earn EXP")}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowLoginModal(false)}
                  className="w-8 h-8 rounded-full flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-slate-800 transition-colors"
                  aria-label="关闭登录弹窗"
                >
                  ✕
                </button>
              </div>

              {/* 方式一：邮箱免密验证码登录（国内直连免翻墙） */}
              {emailConfigured && (
                <form onSubmit={handleEmailVerify} className="space-y-3">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-indigo-600 dark:text-indigo-400">
                    <Mail size={14} />
                    <span>{t("邮箱验证码免密登录（支持 QQ / 163 / Gmail）", "Passwordless Email OTP (QQ / 163 / Gmail)")}</span>
                  </div>

                  <div className="flex gap-2">
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder={t("输入邮箱地址（如123456@gmail.com）", "Email address (e.g. name@gmail.com)")}
                      maxLength={120}
                      className="flex-1 min-w-0 px-3.5 py-2.5 rounded-xl text-xs sm:text-sm bg-white dark:bg-slate-800/90 border border-slate-200 dark:border-white/10 text-slate-800 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/60"
                    />
                    <button
                      type="button"
                      disabled={sendingCode || cooldown > 0 || !email.trim()}
                      onClick={handleSendCode}
                      className="px-3.5 py-2.5 rounded-xl text-xs font-bold bg-indigo-500/15 hover:bg-indigo-500/25 text-indigo-600 dark:text-indigo-300 disabled:opacity-50 whitespace-nowrap transition-colors"
                    >
                      {sendingCode
                        ? t("发送中...", "Sending...")
                        : cooldown > 0
                        ? `${cooldown}s`
                        : t("获取验证码", "Send Code")}
                    </button>
                  </div>

                  <input
                    type="text"
                    inputMode="numeric"
                    value={code}
                    onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                    placeholder={t("输入邮件收到的 6 位数字验证码", "Enter 6-digit verification code")}
                    maxLength={6}
                    className="w-full px-3.5 py-2.5 rounded-xl text-xs sm:text-sm tracking-widest font-mono bg-white dark:bg-slate-800/90 border border-slate-200 dark:border-white/10 text-slate-800 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/60"
                  />

                  <input
                    type="text"
                    value={nickname}
                    onChange={(e) => setNickname(e.target.value)}
                    placeholder={t("显示昵称（选填，首次登录不填默认取邮箱前缀）", "Display nickname (optional)")}
                    maxLength={24}
                    className="w-full px-3.5 py-2 rounded-xl text-xs bg-slate-50/80 dark:bg-slate-800/50 border border-slate-200/70 dark:border-white/5 text-slate-700 dark:text-slate-200 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
                  />

                  {authInfo && (
                    <p className="text-xs font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 px-3 py-2 rounded-xl">
                      {authInfo}
                    </p>
                  )}
                  {authError && (
                    <p className="text-xs font-bold text-rose-600 dark:text-rose-400 bg-rose-500/10 px-3 py-2 rounded-xl">
                      {authError}
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={verifying || code.length !== 6 || !email.trim()}
                    className="w-full py-2.5 rounded-xl text-xs sm:text-sm font-bold bg-indigo-500 hover:bg-indigo-600 disabled:opacity-50 text-white shadow-md shadow-indigo-500/25 transition-all"
                  >
                    {verifying ? t("正在验证登录...", "Verifying...") : t("邮箱验证登录 / 自动注册", "Sign In / Register with Email")}
                  </button>
                </form>
              )}

              {/* 分割线 */}
              <div className="relative flex items-center py-1">
                <div className="flex-grow border-t border-slate-200 dark:border-white/10" />
                <span className="shrink-0 mx-3 text-[11px] font-semibold text-slate-400">
                  {t("或使用第三方账号一键登录", "Or continue with")}
                </span>
                <div className="flex-grow border-t border-slate-200 dark:border-white/10" />
              </div>

              {/* 方式二 & 三：Discord / GitHub OAuth 登录 */}
              <div className="space-y-2.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <a
                    href={discordConfigured ? discordLoginHref : "#"}
                    onClick={(e) => {
                      if (!discordConfigured) {
                        e.preventDefault();
                        setAuthError("Discord 登录尚未配置 Client ID 与 Secret，配置环境变量后即刻生效。");
                      }
                    }}
                    className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-xs sm:text-sm font-bold bg-[#5865F2] hover:bg-[#4752C4] text-white shadow-sm transition-all"
                  >
                    <svg className="w-4 h-4 shrink-0" fill="currentColor" viewBox="0 0 24 24">
                      <path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994.021-.041.001-.09-.041-.106a13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.061 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.028ZM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418Zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418Z" />
                    </svg>
                    Discord 登录
                  </a>

                  <a
                    href={oauthConfigured ? githubLoginHref : "#"}
                    onClick={(e) => {
                      if (!oauthConfigured) {
                        e.preventDefault();
                        setAuthError("GitHub 登录尚未配置 Client ID。");
                      }
                    }}
                    className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-xs sm:text-sm font-bold bg-slate-900 hover:bg-slate-800 dark:bg-white dark:hover:bg-slate-100 text-white dark:text-slate-900 shadow-sm transition-all"
                  >
                    <svg className="w-4 h-4 shrink-0" fill="currentColor" viewBox="0 0 24 24">
                      <path
                        fillRule="evenodd"
                        clipRule="evenodd"
                        d="M12 2C6.477 2 2 6.477 2 12c0 4.42 2.865 8.166 6.839 9.489.5.092.682-.217.682-.482 0-.237-.008-.866-.013-1.7-2.782.603-3.369-1.34-3.369-1.34-.454-1.156-1.11-1.462-1.11-1.462-.908-.62.069-.608.069-.608 1.003.07 1.531 1.03 1.531 1.03.892 1.529 2.341 1.087 2.91.831.092-.646.35-1.086.636-1.336-2.22-.253-4.555-1.11-4.555-4.943 0-1.091.39-1.984 1.029-2.683-.103-.253-.446-1.27.098-2.647 0 0 .84-.269 2.75 1.025A9.578 9.578 0 0112 6.836c.85.004 1.705.114 2.504.336 1.909-1.294 2.747-1.025 2.747-1.025.546 1.379.203 2.394.1 2.647.64.699 1.028 1.592 1.028 2.683 0 3.842-2.339 4.687-4.566 4.935.359.309.678.919.678 1.852 0 1.336-.012 2.415-.012 2.743 0 .267.18.578.688.48C19.138 20.161 22 16.418 22 12c0-5.523-4.477-10-10-10z"
                      />
                    </svg>
                    GitHub 登录
                  </a>
                </div>
                {!emailConfigured && authError && (
                  <p className="text-xs font-bold text-rose-600 dark:text-rose-400 bg-rose-500/10 px-3 py-2 rounded-xl">
                    {authError}
                  </p>
                )}
                <p className="text-[11px] text-center text-slate-400">
                  站长大人请登录喵~
                </p>
              </div>
            </div>
          </div>,
          document.body
        )}
      </>
    );
  }

  const levelTitle = user.level_title || getLevelTitle(user.level);
  const progressPct = user.next_level_exp
    ? Math.min(100, Math.round((user.exp / user.next_level_exp) * 100))
    : 100;

  return (
    <>
      <div className="relative" ref={menuRef}>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="flex items-center gap-2 pl-1.5 pr-3 py-1 rounded-full bg-white/50 dark:bg-slate-800/60 border border-white/40 dark:border-white/10 hover:border-indigo-400/60 transition-all shadow-sm"
        >
          <img
            src={user.avatar_url || "/avatar.jpg"}
            alt={user.username}
            onError={(e) => {
              (e.currentTarget as HTMLImageElement).src = "/avatar.jpg";
            }}
            className="w-6 h-6 rounded-full object-cover"
          />
          <span className="text-[11px] font-black text-indigo-600 dark:text-indigo-400">
            Lv.{user.level} · {levelTitle}
          </span>
        </button>

        {open && (
          <div className="absolute right-0 mt-3 w-72 max-w-[calc(100vw-2rem)] rounded-2xl bg-white/85 dark:bg-slate-900/90 backdrop-blur-xl border border-white/40 dark:border-white/10 shadow-2xl p-4 z-50">
            <button
              type="button"
              title="查看签到规则与等级区间"
              aria-label="查看签到规则与等级区间"
              onClick={() => {
                setShowRules(true);
                setOpen(false);
              }}
              className="absolute top-3 right-3 w-6 h-6 rounded-full flex items-center justify-center text-xs font-black text-slate-500 dark:text-slate-400 bg-white/60 dark:bg-slate-800/70 border border-white/50 dark:border-white/10 hover:text-indigo-600 dark:hover:text-indigo-400 hover:border-indigo-400/60 transition-all"
            >
              ?
            </button>

            <div className="flex items-center gap-3 mb-3 pr-6">
              <img
                src={user.avatar_url || "/avatar.jpg"}
                alt={user.username}
                onError={(e) => {
                  (e.currentTarget as HTMLImageElement).src = "/avatar.jpg";
                }}
                className="w-10 h-10 rounded-full object-cover border border-indigo-400/50"
              />
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="text-sm font-bold text-slate-800 dark:text-white truncate">
                    {user.username}
                  </span>
                  {user.is_admin && (
                    <span className="px-1.5 py-0.5 text-[10px] font-bold rounded bg-rose-500/20 text-rose-500">
                      站长
                    </span>
                  )}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5 flex-wrap">
                  <span className="font-bold text-indigo-600 dark:text-indigo-400">
                    Lv.{user.level} {levelTitle}
                  </span>
                  <span>· {user.exp} / {user.next_level_exp ?? "MAX"} EXP</span>
                </div>
                <div className="text-[10px] text-indigo-500 dark:text-indigo-400 mt-0.5">
                  已连续签到 {user.checkin_streak ?? 0} 天（满7天额外+60）
                </div>
              </div>
            </div>

            <div className="w-full h-1.5 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden mb-3">
              <div
                className="h-full bg-gradient-to-r from-indigo-500 to-rose-500 transition-all duration-500"
                style={{ width: `${progressPct}%` }}
              />
            </div>

            <button
              type="button"
              disabled={busy || user.checked_in_today}
              onClick={handleCheckin}
              className={`w-full py-2 rounded-xl text-xs font-bold transition-all mb-2 ${
                user.checked_in_today
                  ? "bg-slate-200/70 dark:bg-slate-800 text-slate-400 cursor-not-allowed"
                  : "bg-indigo-500 hover:bg-indigo-600 text-white shadow-md shadow-indigo-500/25"
              }`}
            >
              {user.checked_in_today ? t("今日已签到 ✓", "Checked in ✓") : busy ? t("签到中...", "Checking in...") : t("每日签到领经验 (+30 EXP)", "Daily Check-in (+30 EXP)")}
            </button>

            {checkinMsg && (
              <p className="text-[11px] text-center text-indigo-600 dark:text-indigo-400 mb-2">
                {checkinMsg}
              </p>
            )}

            <button
              type="button"
              disabled={busy}
              onClick={handleLogout}
              className="w-full py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 border border-rose-500/25 bg-rose-500/10 text-rose-600 dark:text-rose-400 hover:bg-rose-500/20 transition-colors"
            >
              <LogOut size={13} />
              {t("退出登录", "Sign Out")}
            </button>
          </div>
        )}
      </div>

      {showRules && typeof document !== "undefined" && createPortal(
        <div
          className="fixed inset-0 z-[200] flex items-center justify-center p-4 pt-20 bg-slate-900/50 backdrop-blur-md"
          onClick={() => setShowRules(false)}
        >
          <div
            className="w-full max-w-lg max-h-[85vh] flex flex-col rounded-3xl bg-white/85 dark:bg-slate-900/90 backdrop-blur-xl border border-white/50 dark:border-white/10 shadow-2xl p-6 text-slate-800 dark:text-slate-100"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-black tracking-wide flex items-center gap-2">
                <span className="w-6 h-6 rounded-full bg-gradient-to-r from-indigo-500 to-rose-500 text-white text-xs flex items-center justify-center">
                  ?
                </span>
                签到规则与等级称号
              </h3>
              <button
                type="button"
                onClick={() => setShowRules(false)}
                className="w-7 h-7 rounded-full flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-200/50 dark:hover:bg-slate-800 transition-colors"
              >
                ✕
              </button>
            </div>

            <div className="rounded-2xl bg-indigo-500/10 dark:bg-indigo-500/15 border border-indigo-400/20 p-3.5 mb-4 text-xs space-y-1.5 leading-relaxed">
              <p>
                <span className="font-bold text-indigo-600 dark:text-indigo-400">• 每日基础签到：</span>
                每次签到固定获得 <strong>+30 EXP</strong>（按东八区自然日计算）。
              </p>
              <p>
                <span className="font-bold text-rose-500">• 连续签到奖励：</span>
                连续签到第 7 天（每满 7 天）当天额外再加 <strong>+60 EXP</strong>；断签则连续天数重置，重新从 1 开始计数。
              </p>
            </div>

            <div className="overflow-y-auto pr-1 space-y-1.5">
              <div className="grid grid-cols-12 text-[11px] font-bold text-slate-400 px-3 pb-1">
                <span className="col-span-5">等级与称号</span>
                <span className="col-span-4">累计经验</span>
                <span className="col-span-3 text-right">升级还需</span>
              </div>
              {LEVEL_TABLE.map((row) => {
                const isCurrent = user.level === row.level;
                return (
                  <div
                    key={row.level}
                    className={`grid grid-cols-12 items-center px-3 py-2 rounded-xl text-xs transition-colors ${
                      isCurrent
                        ? "bg-gradient-to-r from-indigo-500/20 to-rose-500/20 border border-indigo-400/40 font-bold"
                        : "bg-white/50 dark:bg-slate-800/40 border border-white/30 dark:border-white/5"
                    }`}
                  >
                    <span className="col-span-5 flex items-center gap-1.5 min-w-0">
                      <span className="text-indigo-600 dark:text-indigo-400 font-black">
                        Lv.{row.level}
                      </span>
                      <span className="truncate text-slate-700 dark:text-slate-200">
                        {row.title}
                      </span>
                      {isCurrent && (
                        <span className="text-[10px] px-1.5 py-0.2 rounded bg-indigo-500 text-white flex-shrink-0">
                          当前
                        </span>
                      )}
                    </span>
                    <span className="col-span-4 font-mono text-slate-600 dark:text-slate-300">
                      {row.total} EXP
                    </span>
                    <span className="col-span-3 text-right text-slate-500 dark:text-slate-400">
                      {row.nextNeed === "已满级" ? "满级" : `+${row.nextNeed}`}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>,
        document.body
      )}
    </>
  );
}
