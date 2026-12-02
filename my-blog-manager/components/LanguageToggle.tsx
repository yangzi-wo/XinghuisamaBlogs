"use client";

import { Globe } from "lucide-react";
import { useLanguage } from "./LanguageProvider";

export default function LanguageToggle() {
  const { lang, toggleLang } = useLanguage();

  return (
    <button
      type="button"
      onClick={toggleLang}
      title={lang === "zh" ? "Switch to English" : "切换为简体中文"}
      aria-label={lang === "zh" ? "Switch to English" : "切换为简体中文"}
      className="inline-flex h-7 items-center gap-1 rounded-full border border-white/40 bg-white/55 px-2.5 text-[11px] font-black text-slate-700 shadow-sm backdrop-blur-md transition-all hover:border-indigo-400/60 hover:text-indigo-600 active:scale-95 dark:border-white/10 dark:bg-slate-800/65 dark:text-slate-200 dark:hover:text-indigo-400"
    >
      <Globe size={12.5} strokeWidth={2.2} />
      <span>{lang === "zh" ? "中 / EN" : "EN / 中"}</span>
    </button>
  );
}
