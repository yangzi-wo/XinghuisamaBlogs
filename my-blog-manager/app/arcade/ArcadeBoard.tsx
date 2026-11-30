"use client";

import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Bomb, Gamepad2, Grid, Image as ImageIcon, Sparkles } from "lucide-react";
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
    icon: <ImageIcon size={20} className="text-indigo-500" />,
  },
  {
    id: "2048",
    title: "2048 · 星轨合成",
    subtitle: "经典数字滑块合成，支持键盘方向键、WASD 与手机触屏手势",
    badge: "益智数字",
    accent: "from-purple-500/20 to-pink-500/20",
    icon: <Grid size={20} className="text-purple-500" />,
  },
  {
    id: "minesweeper",
    title: "星轨扫雷",
    subtitle: "初/中/高三档难度，首击必出安全区，配备手机端插旗切换胶囊",
    badge: "经典逻辑",
    accent: "from-rose-500/20 to-amber-500/20",
    icon: <Bomb size={20} className="text-rose-500" />,
  },
  {
    id: "snake",
    title: "霓虹贪吃蛇",
    subtitle: "高帧率赛博霓虹贪吃蛇，随分数动态提速，自带移动端虚拟方向键",
    badge: "街机反应",
    accent: "from-emerald-500/20 to-cyan-500/20",
    icon: <Gamepad2 size={20} className="text-emerald-500" />,
  },
];

export default function ArcadeBoard() {
  const [activeGame, setActiveGame] = useState<GameId>("puzzle");
  const currentMeta = GAMES.find((g) => g.id === activeGame) || GAMES[0];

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
            看累了技术文章？来一把轻量级毛玻璃街机小游戏放松一下，最高纪录将自动保存在你的浏览器本地。
          </p>
        </div>
      </div>

      {/* 4 款游戏选择卡片网格 */}
      <div className="mb-8 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {GAMES.map((game) => {
          const isSelected = game.id === activeGame;
          return (
            <button
              key={game.id}
              type="button"
              onClick={() => setActiveGame(game.id)}
              className={`group relative flex flex-col justify-between overflow-hidden rounded-3xl border p-5 text-left transition-all duration-300 backdrop-blur-xl ${
                isSelected
                  ? "border-indigo-500 bg-white/80 shadow-xl shadow-indigo-500/15 ring-2 ring-indigo-500/40 dark:border-indigo-400 dark:bg-slate-800/80"
                  : "border-white/50 bg-white/50 hover:-translate-y-1 hover:border-indigo-300/60 hover:bg-white/70 dark:border-white/10 dark:bg-slate-900/50 dark:hover:bg-slate-800/60"
              }`}
            >
              <div
                className={`pointer-events-none absolute -right-8 -top-8 h-24 w-24 rounded-full bg-gradient-to-br ${game.accent} blur-2xl`}
              />
              <div>
                <div className="mb-3 flex items-center justify-between">
                  <div className="flex h-10 w-10 items-center justify-center rounded-2xl border border-white/60 bg-white/80 shadow-sm dark:border-white/10 dark:bg-slate-900/80">
                    {game.icon}
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[10px] font-black ${
                      isSelected
                        ? "bg-indigo-500 text-white"
                        : "bg-slate-200/70 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                    }`}
                  >
                    {game.badge}
                  </span>
                </div>
                <h2 className="text-base font-black text-slate-900 dark:text-white">
                  {game.title}
                </h2>
                <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                  {game.subtitle}
                </p>
              </div>
              <div className="mt-4 flex items-center justify-between border-t border-slate-200/50 pt-2.5 text-[11px] font-black dark:border-white/5">
                <span
                  className={
                    isSelected
                      ? "text-indigo-600 dark:text-indigo-300"
                      : "text-slate-400 group-hover:text-indigo-500"
                  }
                >
                  {isSelected ? "● 正在游玩中" : "点击切换此游戏 →"}
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {/* 主游戏舞台区 */}
      <div className="relative overflow-hidden rounded-[2rem] border border-white/50 bg-white/60 p-5 shadow-2xl backdrop-blur-2xl dark:border-white/10 dark:bg-slate-900/60 sm:p-8">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/60 pb-4 dark:border-white/10">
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
        </div>

        <AnimatePresence mode="wait">
          <motion.div
            key={activeGame}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            transition={{ duration: 0.25 }}
          >
            {activeGame === "puzzle" && <SlidingPuzzleGame />}
            {activeGame === "2048" && <Game2048 />}
            {activeGame === "minesweeper" && <MinesweeperGame />}
            {activeGame === "snake" && <SnakeGame />}
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}
