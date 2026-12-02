"use client";

import type { ReactNode } from "react";
import { Lock } from "lucide-react";
import { openAuthModal } from "./AuthWidget";
import { useSessionStatus } from "./useSessionStatus";
import { useLanguage } from "./LanguageProvider";

const LABEL_EN_MAP: Record<string, string> = {
  "全站搜索": "Site Search",
  "音乐播放器": "Music Player",
  "歌词同步": "Lyrics Sync",
  "归档文章": "Archived Posts",
  "照片墙": "Photo Gallery",
  "碎碎念杂谈": "Chatter & Notes",
  "每日选刊": "Daily Briefing",
  "每日美图": "Daily Pixiv",
};

/**
 * 首页模块锁：未登录时保留模块轮廓，内容模糊 + 禁止交互，点击遮罩弹出登录框
 */
export default function LoginLock({
  label,
  children,
  className = "",
  compact = false,
}: {
  label: string;
  children: ReactNode;
  className?: string;
  compact?: boolean;
}) {
  const { loaded, authenticated } = useSessionStatus();
  const { lang, t } = useLanguage();
  const displayLabel = lang === "en" ? LABEL_EN_MAP[label] || label : label;
  const unlocked = loaded && authenticated;

  if (unlocked) {
    return <div className={`relative flex flex-col w-full ${className}`}>{children}</div>;
  }

  return (
    <div className={`relative flex flex-col w-full ${className}`}>
      {/* 原模块：模糊、不可点击、不可聚焦（inert） */}
      <div
        aria-hidden="true"
        inert
        className={`flex-1 flex flex-col w-full pointer-events-none select-none transition-[filter] duration-500 ${
          loaded ? "blur-[6px] opacity-70" : ""
        }`}
      >
        {children}
      </div>

      {/* 遮罩层：加载完成且确认未登录时显示 */}
      {loaded && (
        <button
          type="button"
          onClick={() => openAuthModal()}
          aria-label={`登录后解锁${label}`}
          className="absolute inset-0 z-20 rounded-3xl flex flex-col items-center justify-center gap-2 bg-white/25 dark:bg-slate-900/35 border border-white/40 dark:border-white/10 backdrop-blur-[2px] cursor-pointer group"
        >
          <span
            className={`flex items-center justify-center rounded-full bg-indigo-500 text-white shadow-lg shadow-indigo-500/30 group-hover:scale-110 transition-transform ${
              compact ? "w-7 h-7" : "w-11 h-11"
            }`}
          >
            <Lock size={compact ? 14 : 20} />
          </span>
          {!compact && (
            <>
              <span className="text-sm font-black text-slate-800 dark:text-white">
                {t(`登录后解锁「${label}」`, `Sign in to unlock ${displayLabel}`)}
              </span>
              <span className="text-[11px] text-slate-600 dark:text-slate-300">
                {t("点击这里登录（邮箱 / Discord / GitHub）", "Click to sign in (Email / Discord / GitHub)")}
              </span>
            </>
          )}
        </button>
      )}
    </div>
  );
}
