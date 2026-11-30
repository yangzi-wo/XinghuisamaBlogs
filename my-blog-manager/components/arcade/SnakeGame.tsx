"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Pause, Play, RotateCcw, Trophy } from "lucide-react";

const GRID_SIZE = 18;
type Point = { x: number; y: number };
type Dir = "UP" | "DOWN" | "LEFT" | "RIGHT";

const INITIAL_SNAKE: Point[] = [
  { x: 8, y: 9 },
  { x: 7, y: 9 },
  { x: 6, y: 9 },
];

function randomFood(snake: Point[]): Point {
  while (true) {
    const p = {
      x: Math.floor(Math.random() * GRID_SIZE),
      y: Math.floor(Math.random() * GRID_SIZE),
    };
    if (!snake.some((s) => s.x === p.x && s.y === p.y)) return p;
  }
}

export default function SnakeGame() {
  const [snake, setSnake] = useState<Point[]>(INITIAL_SNAKE);
  const [food, setFood] = useState<Point>({ x: 13, y: 9 });
  const [dir, setDir] = useState<Dir>("RIGHT");
  const [running, setRunning] = useState(false);
  const [gameOver, setGameOver] = useState(false);
  const [score, setScore] = useState(0);
  const [bestScore, setBestScore] = useState(0);

  const dirRef = useRef<Dir>("RIGHT");
  const lastTickDirRef = useRef<Dir>("RIGHT");

  useEffect(() => {
    try {
      const saved = Number(localStorage.getItem("yz_arcade_snake_best") || 0);
      if (saved > 0) setBestScore(saved);
    } catch {}
  }, []);

  const resetGame = useCallback(() => {
    setSnake(INITIAL_SNAKE);
    setFood(randomFood(INITIAL_SNAKE));
    setDir("RIGHT");
    dirRef.current = "RIGHT";
    lastTickDirRef.current = "RIGHT";
    setScore(0);
    setGameOver(false);
    setRunning(true);
  }, []);

  const changeDir = useCallback((next: Dir) => {
    const cur = lastTickDirRef.current;
    if (
      (cur === "UP" && next === "DOWN") ||
      (cur === "DOWN" && next === "UP") ||
      (cur === "LEFT" && next === "RIGHT") ||
      (cur === "RIGHT" && next === "LEFT")
    ) {
      return;
    }
    dirRef.current = next;
    setDir(next);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (["ArrowUp", "w", "W"].includes(e.key)) {
        e.preventDefault();
        changeDir("UP");
      } else if (["ArrowDown", "s", "S"].includes(e.key)) {
        e.preventDefault();
        changeDir("DOWN");
      } else if (["ArrowLeft", "a", "A"].includes(e.key)) {
        e.preventDefault();
        changeDir("LEFT");
      } else if (["ArrowRight", "d", "D"].includes(e.key)) {
        e.preventDefault();
        changeDir("RIGHT");
      } else if (e.key === " ") {
        e.preventDefault();
        if (gameOver) resetGame();
        else setRunning((r) => !r);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [changeDir, gameOver, resetGame]);

  useEffect(() => {
    if (!running || gameOver) return;
    const speed = Math.max(70, 145 - Math.floor(score / 30) * 8);
    const timer = setInterval(() => {
      setSnake((prev) => {
        const head = prev[0];
        const d = dirRef.current;
        lastTickDirRef.current = d;
        const nextHead: Point = {
          x: d === "LEFT" ? head.x - 1 : d === "RIGHT" ? head.x + 1 : head.x,
          y: d === "UP" ? head.y - 1 : d === "DOWN" ? head.y + 1 : head.y,
        };

        // 撞墙或撞自己
        if (
          nextHead.x < 0 ||
          nextHead.x >= GRID_SIZE ||
          nextHead.y < 0 ||
          nextHead.y >= GRID_SIZE ||
          prev.some((p) => p.x === nextHead.x && p.y === nextHead.y)
        ) {
          setGameOver(true);
          setRunning(false);
          return prev;
        }

        const ate = nextHead.x === food.x && nextHead.y === food.y;
        const nextSnake = ate ? [nextHead, ...prev] : [nextHead, ...prev.slice(0, -1)];

        if (ate) {
          setFood(randomFood(nextSnake));
          setScore((s) => {
            const ns = s + 10;
            if (ns > bestScore) {
              setBestScore(ns);
              try {
                localStorage.setItem("yz_arcade_snake_best", String(ns));
              } catch {}
            }
            return ns;
          });
        }
        return nextSnake;
      });
    }, speed);
    return () => clearInterval(timer);
  }, [running, gameOver, food, score, bestScore]);

  return (
    <div className="flex flex-col items-center">
      {/* 顶部仪表盘 */}
      <div className="mb-5 flex w-full max-w-sm flex-wrap items-center justify-between gap-2">
        <div className="flex gap-2">
          <div className="rounded-2xl border border-white/50 bg-white/60 px-4 py-2 backdrop-blur-md dark:border-white/10 dark:bg-slate-800/60">
            <div className="text-[10px] font-bold text-slate-400">当前得分</div>
            <div className="font-mono text-base font-black text-emerald-600 dark:text-emerald-400">
              {score}
            </div>
          </div>
          <div className="flex items-center gap-1.5 rounded-2xl border border-white/50 bg-white/60 px-4 py-2 backdrop-blur-md dark:border-white/10 dark:bg-slate-800/60">
            <Trophy size={15} className="text-amber-500" />
            <div>
              <div className="text-[10px] font-bold text-slate-400">最高纪录</div>
              <div className="font-mono text-base font-black text-slate-800 dark:text-white">
                {bestScore}
              </div>
            </div>
          </div>
        </div>

        <div className="flex gap-1.5">
          <button
            type="button"
            onClick={() => (gameOver ? resetGame() : setRunning((r) => !r))}
            className="inline-flex items-center gap-1 rounded-2xl bg-indigo-500 px-3.5 py-2 text-xs font-black text-white shadow-md shadow-indigo-500/25 transition hover:bg-indigo-600"
          >
            {running ? <Pause size={14} /> : <Play size={14} />}
            {gameOver ? "重新开始" : running ? "暂停" : "开始"}
          </button>
          <button
            type="button"
            onClick={resetGame}
            className="inline-flex items-center gap-1 rounded-2xl border border-white/50 bg-white/70 px-3 py-2 text-xs font-black text-slate-700 transition hover:border-indigo-300 dark:border-white/10 dark:bg-slate-800/70 dark:text-slate-200"
          >
            <RotateCcw size={14} />
          </button>
        </div>
      </div>

      {/* 霓虹网格画布 */}
      <div className="relative aspect-square w-full max-w-sm overflow-hidden rounded-3xl border border-white/60 bg-slate-950/90 p-2.5 shadow-xl backdrop-blur-xl dark:border-white/10">
        <div
          className="grid h-full w-full gap-[2px]"
          style={{
            gridTemplateColumns: `repeat(${GRID_SIZE}, minmax(0, 1fr))`,
            gridTemplateRows: `repeat(${GRID_SIZE}, minmax(0, 1fr))`,
          }}
        >
          {Array.from({ length: GRID_SIZE * GRID_SIZE }, (_, idx) => {
            const x = idx % GRID_SIZE;
            const y = Math.floor(idx / GRID_SIZE);
            const isHead = snake[0].x === x && snake[0].y === y;
            const isBody = !isHead && snake.some((p) => p.x === x && p.y === y);
            const isFood = food.x === x && food.y === y;
            return (
              <div
                key={idx}
                className={`rounded-[4px] transition-colors duration-75 ${
                  isHead
                    ? "bg-emerald-400 shadow-[0_0_10px_#34d399]"
                    : isBody
                    ? "bg-emerald-500/75"
                    : isFood
                    ? "animate-pulse rounded-full bg-rose-500 shadow-[0_0_12px_#f43f5e]"
                    : "bg-slate-900/60"
                }`}
              />
            );
          })}
        </div>

        {(!running || gameOver) && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-slate-950/70 p-6 text-center text-white backdrop-blur-sm">
            <div className="text-lg font-black">
              {gameOver ? "💥 撞上边界或自身了！" : "🐍 霓虹贪吃蛇"}
            </div>
            {gameOver && (
              <div className="font-mono text-sm text-emerald-300">本局得分：{score}</div>
            )}
            <button
              type="button"
              onClick={() => (gameOver ? resetGame() : setRunning(true))}
              className="inline-flex items-center gap-1.5 rounded-2xl bg-emerald-500 px-5 py-2.5 text-xs font-black text-white shadow-lg shadow-emerald-500/35 hover:bg-emerald-600"
            >
              <Play size={14} />
              {gameOver ? "再来一局" : "点击开始游戏"}
            </button>
          </div>
        )}
      </div>

      {/* 移动端毛玻璃虚拟方向键 */}
      <div className="mt-4 grid grid-cols-3 gap-2 sm:hidden">
        <div />
        <button
          type="button"
          onClick={() => changeDir("UP")}
          className="flex h-12 w-14 items-center justify-center rounded-2xl border border-white/50 bg-white/70 text-slate-800 shadow active:scale-95 dark:border-white/10 dark:bg-slate-800 dark:text-white"
        >
          <ArrowUp size={18} />
        </button>
        <div />
        <button
          type="button"
          onClick={() => changeDir("LEFT")}
          className="flex h-12 w-14 items-center justify-center rounded-2xl border border-white/50 bg-white/70 text-slate-800 shadow active:scale-95 dark:border-white/10 dark:bg-slate-800 dark:text-white"
        >
          <ArrowLeft size={18} />
        </button>
        <button
          type="button"
          onClick={() => changeDir("DOWN")}
          className="flex h-12 w-14 items-center justify-center rounded-2xl border border-white/50 bg-white/70 text-slate-800 shadow active:scale-95 dark:border-white/10 dark:bg-slate-800 dark:text-white"
        >
          <ArrowDown size={18} />
        </button>
        <button
          type="button"
          onClick={() => changeDir("RIGHT")}
          className="flex h-12 w-14 items-center justify-center rounded-2xl border border-white/50 bg-white/70 text-slate-800 shadow active:scale-95 dark:border-white/10 dark:bg-slate-800 dark:text-white"
        >
          <ArrowRight size={18} />
        </button>
      </div>

      <p className="mt-3 text-center text-[11px] text-slate-500 dark:text-slate-400">
        💡 电脑端：方向键或 WASD 控制转向，空格键暂停/继续 · 手机端：使用下方虚拟方向键
      </p>
    </div>
  );
}
