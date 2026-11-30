"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Eye, Image as ImageIcon, RotateCcw, Shuffle, Sparkles, Trophy } from "lucide-react";
import dailyPixiv from "../../data/dailyPixiv.json";

interface ArtworkOption {
  id: string;
  title: string;
  artist: string;
  imageUrl: string;
}

function generateSolved(size: number): number[] {
  return Array.from({ length: size * size }, (_, i) => i);
}

function shuffleValidPuzzle(size: number): number[] {
  const arr = generateSolved(size);
  let emptyIdx = size * size - 1;
  // 通过合法随机移动 120 步打乱，100% 保证华容道有解
  for (let step = 0; step < 120; step++) {
    const r = Math.floor(emptyIdx / size);
    const c = emptyIdx % size;
    const neighbors: number[] = [];
    if (r > 0) neighbors.push((r - 1) * size + c);
    if (r < size - 1) neighbors.push((r + 1) * size + c);
    if (c > 0) neighbors.push(r * size + (c - 1));
    if (c < size - 1) neighbors.push(r * size + (c + 1));
    const pick = neighbors[Math.floor(Math.random() * neighbors.length)];
    [arr[emptyIdx], arr[pick]] = [arr[pick], arr[emptyIdx]];
    emptyIdx = pick;
  }
  return arr;
}

export default function SlidingPuzzleGame() {
  const artworks = useMemo<ArtworkOption[]>(() => {
    const raw = Array.isArray((dailyPixiv as any)?.items) ? (dailyPixiv as any).items : [];
    const safe = raw
      .filter((x: any) => x && !x.isSensitive && x.imageUrl)
      .map((x: any) => ({
        id: String(x.id),
        title: String(x.title || "Pixiv 插画"),
        artist: String(x.artist || "Pixiv Artist"),
        imageUrl: String(x.imageUrl),
      }));
    return safe.length > 0
      ? safe
      : [
          {
            id: "default",
            title: "星轨幻想",
            artist: "StarRail",
            imageUrl: "/images/covers/cover1.jpg",
          },
        ];
  }, []);

  const [size, setSize] = useState<3 | 4>(3);
  const [artIdx, setArtIdx] = useState(0);
  const [tiles, setTiles] = useState<number[]>(() => shuffleValidPuzzle(3));
  const [moves, setMoves] = useState(0);
  const [showHint, setShowHint] = useState(false);
  const [won, setWon] = useState(false);
  const [bestMoves, setBestMoves] = useState<number | null>(null);

  const currentArt = artworks[artIdx % artworks.length] || artworks[0];

  useEffect(() => {
    try {
      const saved = Number(localStorage.getItem(`yz_arcade_puzzle_best_${size}`) || 0);
      setBestMoves(saved > 0 ? saved : null);
    } catch {}
  }, [size]);

  const startNewPuzzle = useCallback(
    (nextSize: 3 | 4 = size) => {
      setTiles(shuffleValidPuzzle(nextSize));
      setMoves(0);
      setWon(false);
    },
    [size]
  );

  const handleTileClick = (index: number) => {
    if (won) return;
    const emptyIndex = tiles.indexOf(size * size - 1);
    const r1 = Math.floor(index / size);
    const c1 = index % size;
    const r2 = Math.floor(emptyIndex / size);
    const c2 = emptyIndex % size;

    if (Math.abs(r1 - r2) + Math.abs(c1 - c2) !== 1) return;

    const next = [...tiles];
    [next[index], next[emptyIndex]] = [next[emptyIndex], next[index]];
    const nextMoves = moves + 1;
    setTiles(next);
    setMoves(nextMoves);

    const isSolved = next.every((val, idx) => val === idx);
    if (isSolved) {
      setWon(true);
      if (bestMoves === null || nextMoves < bestMoves) {
        setBestMoves(nextMoves);
        try {
          localStorage.setItem(`yz_arcade_puzzle_best_${size}`, String(nextMoves));
        } catch {}
      }
    }
  };

  return (
    <div className="flex flex-col items-center">
      {/* 顶部难度与换图栏 */}
      <div className="mb-4 flex w-full max-w-md flex-wrap items-center justify-between gap-2">
        <div className="flex gap-1.5">
          {([3, 4] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => {
                setSize(s);
                startNewPuzzle(s);
              }}
              className={`rounded-2xl px-3.5 py-1.5 text-xs font-black transition ${
                size === s
                  ? "bg-indigo-500 text-white shadow-md shadow-indigo-500/25"
                  : "border border-white/50 bg-white/60 text-slate-700 dark:border-white/10 dark:bg-slate-800/60 dark:text-slate-200"
              }`}
            >
              {s}×{s} 阶
            </button>
          ))}
        </div>

        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setShowHint((v) => !v)}
            className={`inline-flex items-center gap-1 rounded-2xl border px-3 py-1.5 text-xs font-black transition ${
              showHint
                ? "border-amber-400 bg-amber-500 text-white"
                : "border-white/50 bg-white/60 text-slate-700 dark:border-white/10 dark:bg-slate-800/60 dark:text-slate-200"
            }`}
          >
            <Eye size={13} />
            {showHint ? "隐藏原图" : "查看原图"}
          </button>

          <button
            type="button"
            onClick={() => {
              setArtIdx((i) => (i + 1) % artworks.length);
              startNewPuzzle(size);
            }}
            className="inline-flex items-center gap-1 rounded-2xl border border-indigo-400/50 bg-indigo-500/15 px-3 py-1.5 text-xs font-black text-indigo-600 hover:bg-indigo-500/25 dark:text-indigo-300"
          >
            <ImageIcon size={13} />
            换一张每日美图
          </button>

          <button
            type="button"
            onClick={() => startNewPuzzle(size)}
            className="inline-flex items-center gap-1 rounded-2xl bg-indigo-500 px-3 py-1.5 text-xs font-black text-white shadow-md shadow-indigo-500/25 hover:bg-indigo-600"
          >
            <Shuffle size={13} />
            重新打乱
          </button>
        </div>
      </div>

      {/* 步数与当前插画信息 */}
      <div className="mb-4 flex w-full max-w-md items-center justify-between rounded-2xl border border-white/50 bg-white/60 px-4 py-2.5 backdrop-blur-md dark:border-white/10 dark:bg-slate-800/60">
        <div className="min-w-0 pr-3">
          <div className="flex items-center gap-1 text-[10px] font-bold text-indigo-500">
            <Sparkles size={11} />
            联动当期 Pixiv 美图池 ({(artIdx % artworks.length) + 1}/{artworks.length})
          </div>
          <div className="truncate text-xs font-black text-slate-800 dark:text-white">
            《{currentArt.title}》 · @{currentArt.artist}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-4 font-mono text-xs font-black">
          <div>
            <span className="text-slate-400">步数 </span>
            <span className="text-indigo-600 dark:text-indigo-300">{moves}</span>
          </div>
          <div className="flex items-center gap-1">
            <Trophy size={13} className="text-amber-500" />
            <span className="text-slate-700 dark:text-slate-200">
              {bestMoves !== null ? `${bestMoves}步` : "--"}
            </span>
          </div>
        </div>
      </div>

      {/* 拼图棋盘 */}
      <div className="relative aspect-square w-full max-w-sm overflow-hidden rounded-3xl border border-white/60 bg-slate-900/80 p-2.5 shadow-xl backdrop-blur-xl dark:border-white/10">
        {showHint ? (
          <img
            src={currentArt.imageUrl}
            alt={currentArt.title}
            referrerPolicy="no-referrer"
            className="h-full w-full rounded-2xl object-cover"
          />
        ) : (
          <div
            className="grid h-full w-full gap-1.5"
            style={{
              gridTemplateColumns: `repeat(${size}, minmax(0, 1fr))`,
              gridTemplateRows: `repeat(${size}, minmax(0, 1fr))`,
            }}
          >
            {tiles.map((tileVal, idx) => {
              const isEmpty = tileVal === size * size - 1 && !won;
              const origRow = Math.floor(tileVal / size);
              const origCol = tileVal % size;
              const pctX = size > 1 ? (origCol / (size - 1)) * 100 : 0;
              const pctY = size > 1 ? (origRow / (size - 1)) * 100 : 0;

              return (
                <button
                  key={idx}
                  type="button"
                  onClick={() => handleTileClick(idx)}
                  disabled={isEmpty}
                  style={
                    isEmpty
                      ? undefined
                      : {
                          backgroundImage: `url(${currentArt.imageUrl})`,
                          backgroundSize: `${size * 100}% ${size * 100}%`,
                          backgroundPosition: `${pctX}% ${pctY}%`,
                        }
                  }
                  className={`relative overflow-hidden rounded-xl transition-transform duration-150 ${
                    isEmpty
                      ? "border border-dashed border-white/20 bg-slate-950/40"
                      : "border border-white/40 shadow-md hover:scale-[1.02] active:scale-95"
                  }`}
                >
                  {!isEmpty && !won && (
                    <span className="absolute bottom-1 right-1.5 rounded-md bg-slate-950/60 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white/90 backdrop-blur-sm">
                      {tileVal + 1}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}

        {won && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-slate-950/65 p-6 text-center text-white backdrop-blur-sm">
            <div className="text-xl font-black">🎉 拼图完美复原！</div>
            <div className="font-mono text-sm text-indigo-200">共使用 {moves} 步完成</div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => startNewPuzzle(size)}
                className="inline-flex items-center gap-1 rounded-2xl bg-indigo-500 px-4 py-2 text-xs font-black text-white shadow-lg hover:bg-indigo-600"
              >
                <RotateCcw size={13} />
                再玩一次
              </button>
              <button
                type="button"
                onClick={() => {
                  setArtIdx((i) => (i + 1) % artworks.length);
                  startNewPuzzle(size);
                }}
                className="inline-flex items-center gap-1 rounded-2xl border border-white/30 bg-white/15 px-4 py-2 text-xs font-black text-white hover:bg-white/25"
              >
                挑战下一张美图
              </button>
            </div>
          </div>
        )}
      </div>

      <p className="mt-3 text-center text-[11px] text-slate-500 dark:text-slate-400">
        💡 点击空白格上下左右相邻的图块即可滑动移位，把标号按 1~{size * size - 1} 顺序归位即可还原插画
      </p>
    </div>
  );
}
