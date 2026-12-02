"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Lock } from "lucide-react";
import Navbar from "./Navbar";
import { openAuthModal } from "./AuthWidget";
import { isPublicPath, useSessionStatus } from "./useSessionStatus";
import { useLanguage } from "./LanguageProvider";

/**
 * 栏目访问守卫：未登录用户只能访问首页、友链、关于
 * 其余栏目在确认登录前不渲染页面内容，未登录时显示锁定提示
 */
export default function RouteGuard({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { loaded, authenticated } = useSessionStatus();
  const { t } = useLanguage();

  if (isPublicPath(pathname) || (loaded && authenticated)) {
    return <>{children}</>;
  }

  if (!loaded) {
    return (
      <div className="flex-1 min-h-screen flex items-center justify-center">
        <div className="text-sm font-bold text-slate-500 dark:text-slate-400 animate-pulse">
          {t("正在验证身份...", "Verifying session...")}
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen relative">
      <Navbar />
      <main className="w-[92%] max-w-md mx-auto mt-36 md:mt-44 relative z-10">
        <div className="rounded-[32px] bg-white/60 dark:bg-slate-800/60 backdrop-blur-xl border border-white/40 dark:border-white/10 shadow-2xl p-8 text-center space-y-4">
          <div className="w-14 h-14 mx-auto rounded-full bg-indigo-500 text-white flex items-center justify-center shadow-lg shadow-indigo-500/30">
            <Lock size={26} />
          </div>
          <h1 className="text-xl font-black text-slate-900 dark:text-white">
            {t("这个栏目需要登录后才能访问", "Sign in required")}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            {t("登录后即可浏览全部栏目、发表评论并每日签到。", "Sign in to explore all sections, comment, and check in daily.")}
          </p>
          <div className="flex flex-col sm:flex-row gap-2.5 justify-center pt-2">
            <button
              type="button"
              onClick={() => openAuthModal()}
              className="px-5 py-2.5 rounded-xl text-sm font-bold bg-indigo-500 hover:bg-indigo-600 text-white shadow-md shadow-indigo-500/25 transition-all"
            >
              {t("立即登录", "Sign In")}
            </button>
            <Link
              href="/"
              className="px-5 py-2.5 rounded-xl text-sm font-bold bg-white/70 dark:bg-slate-900/60 border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-200 hover:border-indigo-400 transition-all"
            >
              {t("返回首页", "Back Home")}
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}

/**
 * 仅登录用户可见的全局组件（例如悬浮音乐播放器）
 */
export function AuthOnly({ children }: { children: ReactNode }) {
  const { loaded, authenticated } = useSessionStatus();
  if (!loaded || !authenticated) return null;
  return <>{children}</>;
}
