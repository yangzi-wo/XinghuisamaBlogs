"use client";

import { useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { ArrowLeft, Bomb, Gamepad2, Grid, Image as ImageIcon, Play, Sparkles, X } from "lucide-react";
import BackButton from "../../components/BackButton";
import MinesweeperGame from "../../components/arcade/MinesweeperGame";
import Game2048 from "../../components/arcade/Game2048";
import SnakeGame from "../../components/arcade/SnakeGame";
import SlidingPuzzleGame from "../../components/arcade/SlidingPuzzleGame";

type GameId = "puzzle" | "2048" | "minesweeper" | "snake";

interface GameMeta {
  id: GameId;
  title: string;
  subtitle: string;
  badge: string;
  accent: string;
  icon: React.ReactNode;
}

const GAMES: GameMeta[] = [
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
  const currentMeta = GAMES.find((g) => g.id === activeGame) || null;

  useEffect(() => {
    if (!activeGame) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setActiveGame(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeGame]);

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
            星轨游戏厅
          </h1>
          <p className="font-serif text-slate-600 dark:text-slate-400">
            看累了技术文章？来一把小游戏放松一下。
          </p>
        </div>
      </div>

      {/* 4 款游戏选择卡片网格（默认只展示卡片，点击后才展开对应游戏） */}
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        {GAMES.map((game) => (
          <motion.button
            key={game.id}
            layout
            type="button"
            onClick={() => setActiveGame(game.id)}
            className="group relative flex flex-col justify-between overflow-hidden rounded-3xl border border-white/50 bg-white/60 p-6 text-left shadow-xl backdrop-blur-xl transition-all duration-500 hover:-translate-y-1 hover:border-indigo-400/60 hover:shadow-indigo-500/20 dark:border-white/10 dark:bg-slate-800/50 md:p-8"
          >
            <div
              className={`pointer-events-none absolute -right-10 -top-10 h-32 w-32 rounded-full bg-gradient-to-br ${game.accent} blur-2xl transition-transform duration-700 group-hover:scale-125`}
            />
            <div>
              <div className="mb-4 flex items-center justify-between">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-white/60 bg-white/85 shadow-sm dark:border-white/10 dark:bg-slate-900/80">
                  {game.icon}
                </div>
                <span className="rounded-full border border-indigo-500/20 bg-indigo-500/10 px-3 py-1 text-[11px] font-black text-indigo-600 dark:text-indigo-300">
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
              <span className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-500 px-4 py-2 text-xs font-black text-white shadow-md shadow-indigo-500/25 transition group-hover:bg-indigo-600">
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
            className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/65 p-3 backdrop-blur-md sm:p-6"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.94, y: 16 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.94, y: 16 }}
              transition={{ duration: 0.22 }}
              onClick={(e) => e.stopPropagation()}
              className="relative max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-[2rem] border border-white/50 bg-white/85 p-5 shadow-2xl backdrop-blur-2xl dark:border-white/15 dark:bg-slate-900/90 sm:p-8"
            >
              {/* 弹窗顶部栏 */}
              <div className="mb-6 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/70 pb-4 dark:border-white/10">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-indigo-500/10">
                    {currentMeta.icon}
                  </div>
                  <div>
                    <h3 className="text-lg font-black text-slate-900 dark:text-white">
                      {currentMeta.title}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {currentMeta.subtitle}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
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
              {activeGame === "puzzle" && <SlidingPuzzleGame />}
              {activeGame === "2048" && <Game2048 />}
              {activeGame === "minesweeper" && <MinesweeperGame />}
              {activeGame === "snake" && <SnakeGame />}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
