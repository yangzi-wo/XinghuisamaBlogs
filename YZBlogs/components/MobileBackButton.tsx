// src/components/MobileBackButton.tsx
"use client";

import { usePathname, useRouter } from 'next/navigation';
import { ChevronLeft } from 'lucide-react';

export default function MobileBackButton() {
  const router = useRouter();
  const pathname = usePathname() || '/';

  // 首页本身就是根页面，隐藏返回按钮，避免误触退回到 Cloudflare Access 等外部跳板页
  if (pathname === '/' || pathname === '') {
    return null;
  }

  const handleBack = () => {
    const sameOriginReferrer =
      typeof document !== 'undefined' &&
      typeof window !== 'undefined' &&
      document.referrer.startsWith(window.location.origin);

    if (typeof window !== 'undefined' && window.history.length > 1 && sameOriginReferrer) {
      router.back();
    } else {
      router.push('/');
    }
  };

  return (
    <button
      onClick={handleBack}
      // 放在右下角稍微靠上的位置，防止挡住底部的导航转轴
      className="fixed bottom-24 right-4 z-[90] w-11 h-11 flex items-center justify-center bg-white/60 dark:bg-slate-800/60 backdrop-blur-xl border border-white/40 dark:border-white/10 shadow-xl rounded-full text-slate-700 dark:text-slate-200 active:scale-90 transition-all"
      title="返回上一页"
      aria-label="返回上一页"
    >
      <ChevronLeft size={24} />
    </button>
  );
}
