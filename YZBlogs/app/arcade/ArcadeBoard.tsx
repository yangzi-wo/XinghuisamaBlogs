"use client";

import { useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  ArrowLeft,
  Bomb,
  ExternalLink,
  Flame,
  Gamepad2,
  Grid,
  Image as ImageIcon,
  Maximize2,
  Play,
  Sparkles,
  Swords,
  X,
  Zap,
} from "lucide-react";
import BackButton from "../../components/BackButton";
import MinesweeperGame from "../../components/arcade/MinesweeperGame";
import Game2048 from "../../components/arcade/Game2048";
import SnakeGame from "../../components/arcade/SnakeGame";
import SlidingPuzzleGame from "../../components/arcade/SlidingPuzzleGame";
import { useLanguage } from "../../components/LanguageProvider";

type GameId = "sts2" | "pokerogue" | "darkroom" | "puzzle" | "2048" | "minesweeper" | "snake";

interface GameMeta {
  id: GameId;
  title: string;
  subtitle: string;
  badge: string;
  accent: string;
  icon: React.ReactNode;
  externalUrl?: string;
  featured?: boolean;
}

const GAMES: GameMeta[] = [
  {
    id: "sts2",
    title: "杀戮尖塔 2 · 网页版 (Slay the Spire 2)",
    subtitle: "支持 2–4 人房间码在线联机与完整单人肉鸽爬塔，存档保存在浏览器本地",
    badge: "在线联机 · 本地存档",
    accent: "from-amber-500/25 via-rose-500/20 to-purple-500/25",
    icon: <Swords size={22} className="text-amber-500" />,
    externalUrl: "https://sts2.yangziqwq.org/",
    featured: true,
  },
  {
    id: "pokerogue",
    title: "宝可梦肉鸽 · PokéRogue",
    subtitle: "全世代宝可梦肉鸽爬塔完整版，支持中英双语切换与浏览器本地存档",
    badge: "肉鸽爬塔 · 双语",
    accent: "from-yellow-500/25 via-amber-500/20 to-sky-500/25",
    icon: <Zap size={22} className="text-amber-500" />,
    externalUrl: "https://pokerogue.yangziqwq.org/",
  },
  {
    id: "darkroom",
    title: "小黑屋 · A Dark Room",
    subtitle: "从生火建村到废土探险的经典文字 RPG，支持中英双语与本地存档",
    badge: "文字 RPG · 双语",
    accent: "from-orange-500/25 to-amber-500/20",
    icon: <Flame size={22} className="text-orange-500" />,
    externalUrl: "https://darkroom.yangziqwq.org/?lang=zh_cn",
  },
  {
    id: "puzzle",
    title: "二次元美图拼图",
    subtitle: "联动当期 Pixiv 每日美图池，3×3 / 4×4 华容道插画复原挑战",
    badge: "Pixiv 联动",
    accent: "from-indigo-500/20 to-purple-500/20",
    icon: <ImageIcon size={22} className="text-indigo-500" />,
  },
  {
    id: "2048",
    title: "2048 · 星轨合成",
    subtitle: "经典数字滑块合成，支持键盘方向键、WASD 与手机触屏手势",
    badge: "益智数字",
    accent: "from-purple-500/20 to-pink-500/20",
    icon: <Grid size={22} className="text-purple-500" />,
  },
  {
    id: "minesweeper",
    title: "星轨扫雷",
    subtitle: "初/中/高三档难度，首击必出安全区，配备手机端插旗切换胶囊",
    badge: "经典逻辑",
    accent: "from-rose-500/20 to-amber-500/20",
    icon: <Bomb size={22} className="text-rose-500" />,
  },
  {
    id: "snake",
    title: "霓虹贪吃蛇",
    subtitle: "高帧率赛博霓虹贪吃蛇，随分数动态提速，自带移动端虚拟方向键",
    badge: "街机反应",
    accent: "from-emerald-500/20 to-cyan-500/20",
    icon: <Gamepad2 size={22} className="text-emerald-500" />,
  },
];

export default function ArcadeBoard() {
  const [activeGame, setActiveGame] = useState<GameId | null>(null);
  const { t } = useLanguage();
  const currentMeta = GAMES.find((g) => g.id === activeGame) || null;
  const iframeRef = useRef<HTMLIFrameElement | null>(null);

  useEffect(() => {
    if (!activeGame) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setActiveGame(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeGame]);

  const handleFullscreen = () => {
    const el = iframeRef.current;
    if (!el) return;
    if (el.requestFullscreen) {
      el.requestFullscreen().catch(() => {});
    }
  };

  return (
    <div className="relative z-10 mx-auto w-full max-w-6xl px-4 py-10 sm:px-10">
      {/* 顶部返回按钮与标题 */}
      <div className="mb-8 flex flex-col items-center md:items-start">
        <div className="mb-6 flex w-full justify-start">
          <BackButton />
        </div>
        <div className="w-full text-center md:text-left">
          <div className="mb-2 inline-flex items-center gap-1.5 rounded-full border border-indigo-400/30 bg-indigo-500/10 px-3 py-1 text-xs font-black text-indigo-600 dark:text-indigo-300">
            <Sparkles size={13} />
            STAR RAIL ARCADE MATRIX
          </div>
          <h1 className="mb-3 text-4xl font-black uppercase tracking-widest text-slate-900 drop-shadow-sm dark:text-white">
            {t("星轨游戏厅", "Star Rail Arcade")}
          </h1>
          <p className="font-serif text-slate-600 dark:text-slate-400">
            {t("看累了技术文章？来一把小游戏放松一下。", "Tired of reading? Take a break with a mini game.")}
          </p>
        </div>
      </div>

      {/* 游戏选择卡片网格（默认只展示卡片，点击后才展开对应游戏） */}
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        {GAMES.map((game) => (
          <motion.button
            key={game.id}
            layout
            type="button"
            onClick={() => setActiveGame(game.id)}
            className={`group relative flex flex-col justify-between overflow-hidden rounded-3xl border p-6 text-left shadow-xl backdrop-blur-xl transition-all duration-500 hover:-translate-y-1 md:p-8 ${
              game.featured
                ? "md:col-span-2 border-amber-400/60 bg-gradient-to-br from-white/75 via-white/60 to-amber-50/50 hover:border-amber-400 hover:shadow-amber-500/20 dark:border-amber-400/30 dark:from-slate-800/75 dark:via-slate-800/55 dark:to-amber-950/30"
                : "border-white/50 bg-white/60 hover:border-indigo-400/60 hover:shadow-indigo-500/20 dark:border-white/10 dark:bg-slate-800/50"
            }`}
          >
            <div
              className={`pointer-events-none absolute -right-10 -top-10 h-36 w-36 rounded-full bg-gradient-to-br ${game.accent} blur-2xl transition-transform duration-700 group-hover:scale-125`}
            />
            <div>
              <div className="mb-4 flex items-center justify-between">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-white/60 bg-white/85 shadow-sm dark:border-white/10 dark:bg-slate-900/80">
                  {game.icon}
                </div>
                <span
                  className={`rounded-full border px-3 py-1 text-[11px] font-black ${
                    game.featured
                      ? "border-amber-500/30 bg-amber-500/15 text-amber-700 dark:text-amber-300"
                      : "border-indigo-500/20 bg-indigo-500/10 text-indigo-600 dark:text-indigo-300"
                  }`}
                >
                  {game.badge}
                </span>
              </div>
              <h2 className="text-xl font-black text-slate-900 transition-colors group-hover:text-indigo-600 dark:text-white dark:group-hover:text-indigo-400">
                {game.title}
              </h2>
              <p className="mt-2 font-serif text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                {game.subtitle}
              </p>
            </div>
            <div className="mt-6 flex items-center justify-between border-t border-slate-200/50 pt-4 dark:border-white/10">
              <span
                className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-black text-white shadow-md transition ${
                  game.featured
                    ? "bg-amber-500 shadow-amber-500/25 group-hover:bg-amber-600"
                    : "bg-indigo-500 shadow-indigo-500/25 group-hover:bg-indigo-600"
                }`}
              >
                <Play size={13} />
                点开开始游戏
              </span>
              <span className="text-xs font-bold text-slate-400 transition group-hover:translate-x-1 group-hover:text-indigo-500">
                进入街机舱 →
              </span>
            </div>
          </motion.button>
        ))}
      </div>

      {/* 点开后弹出的独立毛玻璃游戏舱模态窗（固定视口 + 内部独立滚动，兼顾 PC 与手机端） */}
      <AnimatePresence>
        {activeGame && currentMeta && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setActiveGame(null)}
            className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/70 p-2 backdrop-blur-md sm:p-6"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.94, y: 16 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.94, y: 16 }}
              transition={{ duration: 0.22 }}
              onClick={(e) => e.stopPropagation()}
              className={`relative max-h-[92vh] w-full overflow-y-auto rounded-[2rem] border border-white/50 bg-white/85 p-4 shadow-2xl backdrop-blur-2xl dark:border-white/15 dark:bg-slate-900/90 sm:p-6 ${
                currentMeta.externalUrl ? "max-w-6xl" : "max-w-3xl"
              }`}
            >
              {/* 弹窗顶部栏 */}
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/70 pb-3 dark:border-white/10">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-indigo-500/10">
                    {currentMeta.icon}
                  </div>
                  <div>
                    <h3 className="text-base font-black text-slate-900 dark:text-white sm:text-lg">
                      {currentMeta.title}
                    </h3>
                    <p className="line-clamp-1 text-xs text-slate-500 dark:text-slate-400">
                      {currentMeta.subtitle}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {currentMeta.externalUrl && (
                    <>
                      <button
                        type="button"
                        onClick={handleFullscreen}
                        className="inline-flex items-center gap-1.5 rounded-2xl bg-indigo-500 px-3.5 py-2 text-xs font-black text-white shadow-sm transition hover:bg-indigo-600"
                      >
                        <Maximize2 size={13} />
                        全屏沉浸
                      </button>
                      <a
                        href={currentMeta.externalUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-2xl border border-slate-200/80 bg-white/80 px-3.5 py-2 text-xs font-black text-slate-700 transition hover:border-indigo-300 hover:text-indigo-600 dark:border-white/10 dark:bg-slate-800 dark:text-slate-200"
                      >
                        <ExternalLink size={13} />
                        独立窗口打开
                      </a>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => setActiveGame(null)}
                    className="inline-flex items-center gap-1.5 rounded-2xl border border-slate-200/80 bg-white/80 px-3.5 py-2 text-xs font-black text-slate-700 transition hover:border-rose-300 hover:text-rose-600 dark:border-white/10 dark:bg-slate-800 dark:text-slate-200"
                  >
                    <ArrowLeft size={14} />
                    返回游戏厅
                  </button>
                  <button
                    type="button"
                    aria-label="关闭游戏窗口"
                    onClick={() => setActiveGame(null)}
                    className="flex h-9 w-9 items-center justify-center rounded-2xl border border-slate-200/80 bg-white/80 text-slate-500 transition hover:bg-rose-500 hover:text-white dark:border-white/10 dark:bg-slate-800 dark:text-slate-300"
                  >
                    <X size={16} />
                  </button>
                </div>
              </div>

              {/* 游戏舞台 */}
              {currentMeta.externalUrl ? (
                <div
                  className={`relative aspect-video w-full overflow-hidden rounded-2xl border border-white/20 shadow-inner ${
                    activeGame === "darkroom" ? "bg-white" : "bg-slate-950"
                  }`}
                >
                  <iframe
                    ref={iframeRef}
                    src={currentMeta.externalUrl}
                    title={currentMeta.title}
                    allow="autoplay; fullscreen; gamepad; clipboard-read; clipboard-write"
                    allowFullScreen
                    className={`h-full w-full border-0 ${activeGame === "darkroom" ? "bg-white" : ""}`}
                  />
                </div>
              ) : (
                <>
                  {activeGame === "puzzle" && <SlidingPuzzleGame />}
                  {activeGame === "2048" && <Game2048 />}
                  {activeGame === "minesweeper" && <MinesweeperGame />}
                  {activeGame === "snake" && <SnakeGame />}
                </>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
