"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Bomb, Flag, Pickaxe, RotateCcw, Timer, Trophy } from "lucide-react";

type DifficultyKey = "easy" | "medium" | "hard";

interface DifficultyConfig {
  label: string;
  rows: number;
  cols: number;
  mines: number;
}

const DIFFICULTIES: Record<DifficultyKey, DifficultyConfig> = {
  easy: { label: "初级 (9×9 · 10雷)", rows: 9, cols: 9, mines: 10 },
  medium: { label: "中级 (12×12 · 22雷)", rows: 12, cols: 12, mines: 22 },
  hard: { label: "高级 (14×16 · 38雷)", rows: 14, cols: 16, mines: 38 },
};

interface Cell {
  row: number;
  col: number;
  isMine: boolean;
  isRevealed: boolean;
  isFlagged: boolean;
  neighborMines: number;
}

const NUMBER_COLORS: Record<number, string> = {
  1: "text-indigo-600 dark:text-indigo-400",
  2: "text-emerald-600 dark:text-emerald-400",
  3: "text-rose-600 dark:text-rose-400",
  4: "text-purple-600 dark:text-purple-400",
  5: "text-amber-600 dark:text-amber-400",
  6: "text-cyan-600 dark:text-cyan-400",
  7: "text-pink-600 dark:text-pink-400",
  8: "text-slate-700 dark:text-slate-200",
};

function createEmptyBoard(rows: number, cols: number): Cell[][] {
  return Array.from({ length: rows }, (_, r) =>
    Array.from({ length: cols }, (_, c) => ({
      row: r,
      col: c,
      isMine: false,
      isRevealed: false,
      isFlagged: false,
      neighborMines: 0,
    }))
  );
}

export default function MinesweeperGame() {
  const [difficulty, setDifficulty] = useState<DifficultyKey>("easy");
  const cfg = DIFFICULTIES[difficulty];

  const [board, setBoard] = useState<Cell[][]>(() => createEmptyBoard(cfg.rows, cfg.cols));
  const [status, setStatus] = useState<"idle" | "playing" | "won" | "lost">("idle");
  const [flagMode, setFlagMode] = useState(false); // 移动端插旗/翻开模式切换
  const [seconds, setSeconds] = useState(0);
  const [bestTimes, setBestTimes] = useState<Record<DifficultyKey, number | null>>({
    easy: null,
    medium: null,
    hard: null,
  });

  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const secondsRef = useRef(0);

  useEffect(() => {
    try {
      const saved = localStorage.getItem("yz_arcade_minesweeper_best");
      if (saved) setBestTimes(JSON.parse(saved));
    } catch {}
  }, []);

  const resetGame = useCallback(
    (diffKey: DifficultyKey = difficulty) => {
      const nextCfg = DIFFICULTIES[diffKey];
      setBoard(createEmptyBoard(nextCfg.rows, nextCfg.cols));
      setStatus("idle");
      setSeconds(0);
      secondsRef.current = 0;
    },
    [difficulty]
  );

  useEffect(() => {
    resetGame(difficulty);
  }, [difficulty, resetGame]);

  useEffect(() => {
    if (status === "playing") {
      timerRef.current = setInterval(() => {
        setSeconds((s) => {
          const next = Math.min(999, s + 1);
          secondsRef.current = next;
          return next;
        });
      }, 1000);
    } else if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [status]);

  const populateMines = (initialBoard: Cell[][], safeR: number, safeC: number): Cell[][] => {
    const rows = cfg.rows;
    const cols = cfg.cols;
    const next = initialBoard.map((row) => row.map((cell) => ({ ...cell })));
    let placed = 0;

    while (placed < cfg.mines) {
      const r = Math.floor(Math.random() * rows);
      const c = Math.floor(Math.random() * cols);
      if (next[r][c].isMine) continue;
      // 保证首击及其周围 3x3 安全无雷
      if (Math.abs(r - safeR) <= 1 && Math.abs(c - safeC) <= 1) continue;
      next[r][c].isMine = true;
      placed++;
    }

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (next[r][c].isMine) continue;
        let count = 0;
        for (let dr = -1; dr <= 1; dr++) {
          for (let dc = -1; dc <= 1; dc++) {
            const nr = r + dr;
            const nc = c + dc;
            if (nr >= 0 && nr < rows && nc >= 0 && nc < cols && next[nr][nc].isMine) {
              count++;
            }
          }
        }
        next[r][c].neighborMines = count;
      }
    }
    return next;
  };

  const floodReveal = (grid: Cell[][], startR: number, startC: number) => {
    const rows = cfg.rows;
    const cols = cfg.cols;
    const stack: [number, number][] = [[startR, startC]];

    while (stack.length > 0) {
      const [r, c] = stack.pop()!;
      const cell = grid[r][c];
      if (cell.isRevealed || cell.isFlagged) continue;
      cell.isRevealed = true;
      if (cell.neighborMines === 0 && !cell.isMine) {
        for (let dr = -1; dr <= 1; dr++) {
          for (let dc = -1; dc <= 1; dc++) {
            const nr = r + dr;
            const nc = c + dc;
            if (nr >= 0 && nr < rows && nc >= 0 && nc < cols && !grid[nr][nc].isRevealed) {
              stack.push([nr, nc]);
            }
          }
        }
      }
    }
  };

  const checkWin = (grid: Cell[][]): boolean => {
    for (const row of grid) {
      for (const cell of row) {
        if (!cell.isMine && !cell.isRevealed) return false;
      }
    }
    return true;
  };

  const handleCellClick = (r: number, c: number) => {
    if (status === "won" || status === "lost") return;

    if (flagMode) {
      handleToggleFlag(r, c);
      return;
    }

    let next = board.map((row) => row.map((cell) => ({ ...cell })));
    if (next[r][c].isFlagged || next[r][c].isRevealed) return;

    if (status === "idle") {
      next = populateMines(next, r, c);
      setStatus("playing");
    }

    if (next[r][c].isMine) {
      // 踩雷，展示所有地雷
      for (const row of next) {
        for (const cell of row) {
          if (cell.isMine) cell.isRevealed = true;
        }
      }
      setBoard(next);
      setStatus("lost");
      return;
    }

    floodReveal(next, r, c);

    if (checkWin(next)) {
      setStatus("won");
      const finalSec = secondsRef.current;
      const currentBest = bestTimes[difficulty];
      if (currentBest === null || finalSec < currentBest) {
        const updated = { ...bestTimes, [difficulty]: finalSec };
        setBestTimes(updated);
        try {
          localStorage.setItem("yz_arcade_minesweeper_best", JSON.stringify(updated));
        } catch {}
      }
    }

    setBoard(next);
  };

  const handleToggleFlag = (r: number, c: number, e?: React.MouseEvent) => {
    if (e) e.preventDefault();
    if (status === "won" || status === "lost") return;
    const next = board.map((row) => row.map((cell) => ({ ...cell })));
    if (next[r][c].isRevealed) return;
    next[r][c].isFlagged = !next[r][c].isFlagged;
    setBoard(next);
  };

  const flagsCount = board.reduce(
    (sum, row) => sum + row.filter((c) => c.isFlagged).length,
    0
  );

  return (
    <div className="flex flex-col items-center">
      {/* 顶部难度胶囊按钮与状态栏 */}
      <div className="mb-5 flex w-full flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {(Object.keys(DIFFICULTIES) as DifficultyKey[]).map((key) => {
            const active = difficulty === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setDifficulty(key)}
                className={`rounded-2xl px-3.5 py-1.5 text-xs font-black transition ${
                  active
                    ? "bg-indigo-500 text-white shadow-md shadow-indigo-500/30"
                    : "border border-white/50 bg-white/60 text-slate-700 hover:border-indigo-300 dark:border-white/10 dark:bg-slate-800/60 dark:text-slate-300"
                }`}
              >
                {DIFFICULTIES[key].label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* 移动端友好：点击翻开 / 插旗模式切换胶囊 */}
          <button
            type="button"
            onClick={() => setFlagMode((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-2xl border px-3.5 py-1.5 text-xs font-black transition ${
              flagMode
                ? "border-amber-400 bg-amber-500 text-white shadow-md shadow-amber-500/25"
                : "border-white/50 bg-white/60 text-slate-700 dark:border-white/10 dark:bg-slate-800/60 dark:text-slate-200"
            }`}
          >
            {flagMode ? <Flag size={13} /> : <Pickaxe size={13} />}
            {flagMode ? "当前：插旗排雷模式" : "当前：翻开探索模式"}
          </button>

          <button
            type="button"
            onClick={() => resetGame(difficulty)}
            className="inline-flex items-center gap-1.5 rounded-2xl bg-indigo-500 px-3.5 py-1.5 text-xs font-black text-white shadow-md shadow-indigo-500/25 transition hover:bg-indigo-600"
          >
            <RotateCcw size={13} />
            重新开局
          </button>
        </div>
      </div>

      {/* 仪表盘 */}
      <div className="mb-5 grid w-full max-w-lg grid-cols-3 gap-3">
        <div className="flex items-center justify-center gap-2 rounded-2xl border border-white/50 bg-white/60 px-3 py-2.5 backdrop-blur-md dark:border-white/10 dark:bg-slate-800/60">
          <Bomb size={16} className="text-rose-500" />
          <div className="text-left">
            <div className="text-[10px] text-slate-400">剩余雷数</div>
            <div className="font-mono text-sm font-black text-slate-800 dark:text-white">
              {Math.max(0, cfg.mines - flagsCount)}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-center gap-2 rounded-2xl border border-white/50 bg-white/60 px-3 py-2.5 backdrop-blur-md dark:border-white/10 dark:bg-slate-800/60">
          <Timer size={16} className="text-indigo-500" />
          <div className="text-left">
            <div className="text-[10px] text-slate-400">用时</div>
            <div className="font-mono text-sm font-black text-slate-800 dark:text-white">
              {seconds}s
            </div>
          </div>
        </div>

        <div className="flex items-center justify-center gap-2 rounded-2xl border border-white/50 bg-white/60 px-3 py-2.5 backdrop-blur-md dark:border-white/10 dark:bg-slate-800/60">
          <Trophy size={16} className="text-amber-500" />
          <div className="text-left">
            <div className="text-[10px] text-slate-400">最快纪录</div>
            <div className="font-mono text-sm font-black text-slate-800 dark:text-white">
              {bestTimes[difficulty] !== null ? `${bestTimes[difficulty]}s` : "--"}
            </div>
          </div>
        </div>
      </div>

      {/* 胜负横幅 */}
      {(status === "won" || status === "lost") && (
        <div
          className={`mb-4 flex w-full max-w-lg items-center justify-between rounded-2xl border px-4 py-2.5 text-xs font-black ${
            status === "won"
              ? "border-emerald-400/50 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
              : "border-rose-400/50 bg-rose-500/15 text-rose-600 dark:text-rose-300"
          }`}
        >
          <span>
            {status === "won"
              ? `🎉 恭喜排雷成功！用时 ${seconds} 秒`
              : "💥 砰！不小心踩到星轨地雷了"}
          </span>
          <button
            type="button"
            onClick={() => resetGame(difficulty)}
            className="rounded-xl bg-white/80 px-3 py-1 text-slate-800 shadow-sm hover:bg-white dark:bg-slate-800 dark:text-white"
          >
            再来一局
          </button>
        </div>
      )}

      {/* 棋盘区域（支持在小屏横向滚动避免挤压） */}
      <div className="max-w-full overflow-x-auto rounded-3xl border border-white/60 bg-white/50 p-3 shadow-inner backdrop-blur-xl dark:border-white/10 dark:bg-slate-900/60 sm:p-4">
        <div
          className="grid gap-1"
          style={{
            gridTemplateColumns: `repeat(${cfg.cols}, minmax(0, 1fr))`,
          }}
        >
          {board.map((row) =>
            row.map((cell) => {
              const sizeClass =
                difficulty === "easy"
                  ? "h-8 w-8 sm:h-9 sm:w-9 text-sm"
                  : difficulty === "medium"
                  ? "h-7 w-7 sm:h-8 sm:w-8 text-xs"
                  : "h-6 w-6 sm:h-7 sm:w-7 text-xs";
              return (
                <button
                  key={`${cell.row}-${cell.col}`}
                  type="button"
                  onClick={() => handleCellClick(cell.row, cell.col)}
                  onContextMenu={(e) => handleToggleFlag(cell.row, cell.col, e)}
                  className={`flex select-none items-center justify-center rounded-lg font-mono font-black transition-all ${sizeClass} ${
                    cell.isRevealed
                      ? cell.isMine
                        ? "bg-rose-500 text-white shadow-inner"
                        : "border border-slate-200/60 bg-white/40 dark:border-white/5 dark:bg-slate-950/50"
                      : cell.isFlagged
                      ? "border border-amber-400/60 bg-amber-500/20 text-amber-600 shadow-sm dark:text-amber-300"
                      : "border border-white/70 bg-white/85 shadow-sm hover:scale-105 hover:border-indigo-400 hover:bg-indigo-50/90 active:scale-95 dark:border-white/15 dark:bg-slate-800/90 dark:hover:bg-slate-700"
                  }`}
                >
                  {cell.isRevealed ? (
                    cell.isMine ? (
                      <Bomb size={14} />
                    ) : cell.neighborMines > 0 ? (
                      <span className={NUMBER_COLORS[cell.neighborMines]}>
                        {cell.neighborMines}
                      </span>
                    ) : null
                  ) : cell.isFlagged ? (
                    <Flag size={13} className="fill-amber-500 text-amber-500" />
                  ) : null}
                </button>
              );
            })
          )}
        </div>
      </div>

      <p className="mt-3 text-center text-[11px] text-slate-500 dark:text-slate-400">
        💡 电脑端：左键翻开、右键插旗 · 手机端：可点击上方「插旗排雷模式」切换点击行为（首击必出安全区）
      </p>
    </div>
  );
}
