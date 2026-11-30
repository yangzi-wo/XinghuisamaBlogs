"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { RotateCcw, Trophy, Undo2 } from "lucide-react";

type Board = number[][];

const TILE_STYLES: Record<number, string> = {
  0: "bg-slate-200/50 dark:bg-slate-800/40 text-transparent",
  2: "bg-white/90 dark:bg-slate-800 text-slate-700 dark:text-slate-100 border border-white/60 dark:border-white/10",
  4: "bg-indigo-50/90 dark:bg-indigo-950/70 text-indigo-700 dark:text-indigo-200 border border-indigo-200/60 dark:border-indigo-500/20",
  8: "bg-indigo-500 text-white shadow-md shadow-indigo-500/25",
  16: "bg-violet-500 text-white shadow-md shadow-violet-500/25",
  32: "bg-purple-500 text-white shadow-md shadow-purple-500/25",
  64: "bg-fuchsia-500 text-white shadow-md shadow-fuchsia-500/30",
  128: "bg-pink-500 text-white shadow-lg shadow-pink-500/30",
  256: "bg-rose-500 text-white shadow-lg shadow-rose-500/30",
  512: "bg-amber-500 text-white shadow-lg shadow-amber-500/35",
  1024: "bg-emerald-500 text-white shadow-lg shadow-emerald-500/35",
  2048: "bg-gradient-to-br from-indigo-500 via-purple-500 to-pink-500 text-white shadow-xl shadow-purple-500/40 ring-2 ring-white/80",
};

function createEmpty(): Board {
  return Array.from({ length: 4 }, () => [0, 0, 0, 0]);
}

function addRandomTile(grid: Board): Board {
  const next = grid.map((r) => [...r]);
  const empty: [number, number][] = [];
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      if (next[r][c] === 0) empty.push([r, c]);
    }
  }
  if (empty.length === 0) return next;
  const [r, c] = empty[Math.floor(Math.random() * empty.length)];
  next[r][c] = Math.random() < 0.9 ? 2 : 4;
  return next;
}

function slideRowLeft(row: number[]): { newRow: number[]; gained: number } {
  const nonZero = row.filter((x) => x !== 0);
  const merged: number[] = [];
  let gained = 0;
  let i = 0;
  while (i < nonZero.length) {
    if (i + 1 < nonZero.length && nonZero[i] === nonZero[i + 1]) {
      const val = nonZero[i] * 2;
      merged.push(val);
      gained += val;
      i += 2;
    } else {
      merged.push(nonZero[i]);
      i += 1;
    }
  }
  while (merged.length < 4) merged.push(0);
  return { newRow: merged, gained };
}

function rotateLeft(grid: Board): Board {
  const res = createEmpty();
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      res[3 - c][r] = grid[r][c];
    }
  }
  return res;
}

function rotateRight(grid: Board): Board {
  const res = createEmpty();
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      res[c][3 - r] = grid[r][c];
    }
  }
  return res;
}

function hasValidMoves(grid: Board): boolean {
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      if (grid[r][c] === 0) return true;
      if (c < 3 && grid[r][c] === grid[r][c + 1]) return true;
      if (r < 3 && grid[r][c] === grid[r + 1][c]) return true;
    }
  }
  return false;
}

export default function Game2048() {
  const [board, setBoard] = useState<Board>(() => addRandomTile(addRandomTile(createEmpty())));
  const [prevBoard, setPrevBoard] = useState<Board | null>(null);
  const [score, setScore] = useState(0);
  const [bestScore, setBestScore] = useState(0);
  const [gameOver, setGameOver] = useState(false);

  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    try {
      const saved = Number(localStorage.getItem("yz_arcade_2048_best") || 0);
      if (saved > 0) setBestScore(saved);
    } catch {}
  }, []);

  const initGame = useCallback(() => {
    setBoard(addRandomTile(addRandomTile(createEmpty())));
    setPrevBoard(null);
    setScore(0);
    setGameOver(false);
  }, []);

  const move = useCallback(
    (dir: "left" | "right" | "up" | "down") => {
      if (gameOver) return;
      let working = board.map((r) => [...r]);

      if (dir === "up") working = rotateLeft(working);
      else if (dir === "right") working = rotateLeft(rotateLeft(working));
      else if (dir === "down") working = rotateRight(working);

      let totalGained = 0;
      const slid = working.map((row) => {
        const { newRow, gained } = slideRowLeft(row);
        totalGained += gained;
        return newRow;
      });

      let restored = slid;
      if (dir === "up") restored = rotateRight(slid);
      else if (dir === "right") restored = rotateLeft(rotateLeft(slid));
      else if (dir === "down") restored = rotateLeft(slid);

      const changed = JSON.stringify(board) !== JSON.stringify(restored);
      if (!changed) return;

      setPrevBoard(board);
      const withNew = addRandomTile(restored);
      setBoard(withNew);

      const nextScore = score + totalGained;
      setScore(nextScore);
      if (nextScore > bestScore) {
        setBestScore(nextScore);
        try {
          localStorage.setItem("yz_arcade_2048_best", String(nextScore));
        } catch {}
      }

      if (!hasValidMoves(withNew)) {
        setGameOver(true);
      }
    },
    [board, bestScore, gameOver, score]
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (["ArrowLeft", "a", "A"].includes(e.key)) {
        e.preventDefault();
        move("left");
      } else if (["ArrowRight", "d", "D"].includes(e.key)) {
        e.preventDefault();
        move("right");
      } else if (["ArrowUp", "w", "W"].includes(e.key)) {
        e.preventDefault();
        move("up");
      } else if (["ArrowDown", "s", "S"].includes(e.key)) {
        e.preventDefault();
        move("down");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [move]);

  return (
    <div className="flex flex-col items-center">
      {/* 顶部仪表盘与操作按钮 */}
      <div className="mb-5 flex w-full max-w-sm flex-wrap items-center justify-between gap-2">
        <div className="flex gap-2">
          <div className="rounded-2xl border border-white/50 bg-white/60 px-4 py-2 backdrop-blur-md dark:border-white/10 dark:bg-slate-800/60">
            <div className="text-[10px] font-bold text-slate-400">当前得分</div>
            <div className="font-mono text-base font-black text-indigo-600 dark:text-indigo-300">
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
            disabled={!prevBoard}
            onClick={() => {
              if (prevBoard) {
                setBoard(prevBoard);
                setPrevBoard(null);
                setGameOver(false);
              }
            }}
            className="inline-flex items-center gap-1 rounded-2xl border border-white/50 bg-white/70 px-3 py-2 text-xs font-black text-slate-700 transition hover:border-indigo-300 disabled:opacity-40 dark:border-white/10 dark:bg-slate-800/70 dark:text-slate-200"
          >
            <Undo2 size={14} />
            悔棋
          </button>
          <button
            type="button"
            onClick={initGame}
            className="inline-flex items-center gap-1 rounded-2xl bg-indigo-500 px-3.5 py-2 text-xs font-black text-white shadow-md shadow-indigo-500/25 transition hover:bg-indigo-600"
          >
            <RotateCcw size={14} />
            新局
          </button>
        </div>
      </div>

      {/* 4x4 棋盘（支持触摸滑动） */}
      <div
        onTouchStart={(e) => {
          const t = e.touches[0];
          touchStartRef.current = { x: t.clientX, y: t.clientY };
        }}
        onTouchEnd={(e) => {
          if (!touchStartRef.current) return;
          const t = e.changedTouches[0];
          const dx = t.clientX - touchStartRef.current.x;
          const dy = t.clientY - touchStartRef.current.y;
          touchStartRef.current = null;
          if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) return;
          if (Math.abs(dx) > Math.abs(dy)) {
            move(dx > 0 ? "right" : "left");
          } else {
            move(dy > 0 ? "down" : "up");
          }
        }}
        className="relative w-full max-w-sm touch-none select-none rounded-3xl border border-white/60 bg-white/50 p-3.5 shadow-xl backdrop-blur-xl dark:border-white/10 dark:bg-slate-900/60"
      >
        <div className="grid aspect-square grid-cols-4 gap-2.5">
          {board.map((row, rIdx) =>
            row.map((val, cIdx) => {
              const style =
                TILE_STYLES[val] ||
                "bg-gradient-to-br from-amber-500 to-rose-600 text-white shadow-xl";
              return (
                <div
                  key={`${rIdx}-${cIdx}`}
                  className={`flex items-center justify-center rounded-2xl font-mono font-black transition-all duration-150 ${style} ${
                    val >= 1024 ? "text-lg sm:text-xl" : "text-xl sm:text-2xl"
                  }`}
                >
                  {val > 0 ? val : ""}
                </div>
              );
            })
          )}
        </div>

        {gameOver && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 rounded-3xl bg-slate-950/75 p-6 text-center text-white backdrop-blur-md">
            <div className="text-xl font-black">星轨能量已满（无法继续合并）</div>
            <div className="font-mono text-sm text-indigo-200">最终得分：{score}</div>
            <button
              type="button"
              onClick={initGame}
              className="rounded-2xl bg-indigo-500 px-5 py-2 text-xs font-black text-white shadow-lg shadow-indigo-500/40 hover:bg-indigo-600"
            >
              再来一局
            </button>
          </div>
        )}
      </div>

      <p className="mt-3 text-center text-[11px] text-slate-500 dark:text-slate-400">
        💡 电脑端：使用方向键或 WASD 移动合成 · 手机端：直接在棋盘上向四周滑动
      </p>
    </div>
  );
}
