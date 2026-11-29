"use client";

import { createContext, useContext, useState, useRef, useEffect, ReactNode } from 'react';
import { siteConfig } from '../siteConfig';

const LRC_META_LABELS: Record<string, string> = {
  ti: '曲名',
  ar: '歌手',
  al: '专辑',
  lyricist: '作词',
  composer: '作曲',
  arranger: '编曲',
};

// 【增强版 LRC 歌词解析：支持头部曲名/作者/编曲显示 + 同时间戳双语、原文【翻译】、原文 // 翻译】
function splitBilingualLine(raw: string): { text: string; translation?: string } {
  const bracketMatch = raw.match(/^(.*?)\s*【([^】]+)】\s*$/);
  if (bracketMatch && bracketMatch[1].trim() && bracketMatch[2].trim()) {
    return { text: bracketMatch[1].trim(), translation: bracketMatch[2].trim() };
  }
  const slashMatch = raw.match(/^(.*?)\s*\/\/\s*(.+?)\s*$/);
  if (slashMatch && slashMatch[1].trim() && slashMatch[2].trim()) {
    return { text: slashMatch[1].trim(), translation: slashMatch[2].trim() };
  }
  return { text: raw };
}

function parseLrc(lrcText: string) {
  if (!lrcText || lrcText.length > 50000) return [];

  const lines = lrcText.split(/\r?\n/);
  const metaEntries: { time: number; text: string }[] = [];
  const rawEntries: { time: number; text: string; translation?: string }[] = [];

  for (const line of lines) {
    const metaMatch = line.trim().match(/^\[(ti|ar|al|lyricist|composer|arranger):(.+)\]$/i);
    if (metaMatch) {
      const label = LRC_META_LABELS[metaMatch[1].toLowerCase()];
      const val = metaMatch[2].trim();
      if (label && val) {
        metaEntries.push({ time: 0, text: `${label}：${val}` });
      }
      continue;
    }
    const matches = [...line.matchAll(/\[(\d{2,}):(\d{2})(?:\.(\d{2,3}))?\]/g)];
    if (matches.length > 0) {
      const text = line.replace(/\[\d{2,}:\d{2}(?:\.\d{2,3})?\]/g, '').trim();
      const cleanText = text.replace(/[\u0000-\u001F\u007F-\u009F\u200B-\u200D\uFEFF]/g, "");

      if (cleanText) {
        const parsedLine = splitBilingualLine(cleanText);
        for (const match of matches) {
          const min = parseInt(match[1], 10);
          const sec = parseInt(match[2], 10);
          const ms = match[3] ? parseInt(match[3], 10) : 0;
          const divisor = match[3] && match[3].length === 3 ? 1000 : 100;
          const time = min * 60 + sec + ms / divisor;
          rawEntries.push({ time, text: parsedLine.text, translation: parsedLine.translation });
        }
      }
    }
  }

  rawEntries.sort((a, b) => a.time - b.time);

  const grouped: { time: number; text: string; translation?: string }[] = [];
  for (const entry of rawEntries) {
    const last = grouped[grouped.length - 1];
    if (last && Math.abs(last.time - entry.time) < 0.05 && !last.translation && !entry.translation) {
      last.translation = entry.text;
    } else {
      grouped.push({ time: entry.time, text: entry.text, ...(entry.translation ? { translation: entry.translation } : {}) });
    }
  }
  return [...metaEntries, ...grouped];
}

// 🌟 1. 扩充 Context 类型，加入 MusicPage 需要的所有属性
type PlayMode = 'loop' | 'single' | 'random';

interface MusicContextType {
  playlist: any[];
  currentIndex: number;
  currentSong: any; // 扩展了 lyrics 属性
  isPlaying: boolean;
  progress: number;
  currentTime: number;
  duration: number;
  currentLyric: string;
  isLoading: boolean;
  volume: number;
  isMuted: boolean;
  playMode: PlayMode;

  togglePlay: () => void;
  nextSong: () => void;
  prevSong: () => void;
  handleSeek: (e: React.ChangeEvent<HTMLInputElement>) => void;
  playSong: (index: number) => void;
  setVolume: (value: number) => void;
  toggleMute: () => void;
  togglePlayMode: () => void;
}

const MusicContext = createContext<MusicContextType | null>(null);

export function MusicProvider({ children }: { children: ReactNode }) {
  const [playlist, setPlaylist] = useState<any[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [lyrics, setLyrics] = useState<{ time: number; text: string }[]>([]);
  const [currentLyric, setCurrentLyric] = useState("正在连接高可用神经云端...");
  const [isLoading, setIsLoading] = useState(true);

  // 🌟 2. 新增音量和播放模式状态
  const [volume, setVolumeState] = useState(1);
  const [isMuted, setIsMuted] = useState(false);
  const [playMode, setPlayMode] = useState<PlayMode>('loop');

  const audioRef = useRef<HTMLAudioElement>(null);
  const randomHistoryRef = useRef<number[]>([]);
  const isPlayingRef = useRef(isPlaying);
  isPlayingRef.current = isPlaying;

  useEffect(() => {
    try {
      const saved = localStorage.getItem('blog-music-play-mode');
      if (saved === 'loop' || saved === 'single' || saved === 'random') {
        setPlayMode(saved);
      }
    } catch { /* ignore storage errors */ }
  }, []);

  useEffect(() => {
    const localTracks = Array.isArray((siteConfig as any).localTracks) ? (siteConfig as any).localTracks : [];
    const localPlaylist = localTracks
      .filter((t: any) => t && t.src)
      .map((t: any) => ({
        id: t.id || Math.random().toString(),
        title: t.title || '未知歌曲',
        artist: t.artist || '未知歌手',
        cover: t.cover || '/avatar.jpg',
        src: t.src,
        lrcUrl: t.lrcUrl || null,
        lyrics: [] as { time: number; text: string }[],
      }));

    if (localPlaylist.length > 0) {
      setPlaylist(localPlaylist);
      setIsLoading(false);
    } else {
      setCurrentLyric("请在控制台添加本地音乐");
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (playlist.length === 0) return;
    let isMounted = true;
    const currentSong = playlist[currentIndex];
    setLyrics([]);
    setCurrentLyric(currentSong.lrcUrl ? "♪ 正在加载歌词 ♪" : "♪ 纯享音乐 ♪");
    if (currentSong.lyrics && currentSong.lyrics.length > 0) {
      if (isMounted) {
        setLyrics(currentSong.lyrics);
        setCurrentLyric(currentSong.lyrics[0]?.text || "\u266a \u7eaf\u4eab\u97f3\u4e50 \u266a");
      }
    } else if (currentSong.lrcUrl) {
      fetch(currentSong.lrcUrl)
        .then(res => res.text())
        .then(text => {
          if (isMounted) {
             const parsed = parseLrc(text);
             setLyrics(parsed);
             setCurrentLyric(parsed[0]?.text || "\u266a \u7eaf\u4eab\u97f3\u4e50 \u266a");
             setPlaylist(prev => {
                const newPlaylist = [...prev];
                if (newPlaylist[currentIndex]) {
                  newPlaylist[currentIndex].lyrics = parsed;
                }
                return newPlaylist;
             });
          }
        })
        .catch(() => { if (isMounted) setCurrentLyric("\u266a \u7eaf\u4eab\u97f3\u4e50 \u266a"); });
    }

    if (isPlayingRef.current && audioRef.current) {
      const playPromise = audioRef.current.play();
      if (playPromise !== undefined) {
        playPromise.catch((err) => {
          if (err?.name !== 'AbortError') setIsPlaying(false);
        });
      }
    }
    return () => { isMounted = false; };
  }, [currentIndex, playlist.length]); // 移除 playlist 依赖防止无限循环，只依赖长度

  // 🌟 4. 同步音量到 audio 元素
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.volume = isMuted ? 0 : volume;
    }
  }, [volume, isMuted]);

  const togglePlay = () => {
    if (audioRef.current) {
      if (isPlaying) audioRef.current.pause();
      else audioRef.current.play().catch(() => setIsPlaying(false));
      setIsPlaying(!isPlaying);
    }
  };

  const pickRandomIndex = (excludeIndex: number, length: number) => {
    if (length <= 1) return 0;
    let nextIdx = excludeIndex;
    while (nextIdx === excludeIndex) {
      nextIdx = Math.floor(Math.random() * length);
    }
    return nextIdx;
  };

  // 🌟 5. 重写 nextSong，加入对随机模式（不重复当前曲目）及单曲边界的处理
  const nextSong = () => {
    if (playlist.length === 0) return;
    if (playlist.length === 1) {
      if (audioRef.current) {
        audioRef.current.currentTime = 0;
        if (isPlaying) audioRef.current.play().catch(() => setIsPlaying(false));
      }
      return;
    }
    if (playMode === 'random') {
      setCurrentIndex(prev => {
        randomHistoryRef.current.push(prev);
        if (randomHistoryRef.current.length > 50) randomHistoryRef.current.shift();
        return pickRandomIndex(prev, playlist.length);
      });
    } else {
      setCurrentIndex((prev) => (prev + 1) % playlist.length);
    }
  };

  const prevSong = () => {
    if (playlist.length === 0) return;
    if (playlist.length === 1) {
      if (audioRef.current) {
        audioRef.current.currentTime = 0;
        if (isPlaying) audioRef.current.play().catch(() => setIsPlaying(false));
      }
      return;
    }
    if (playMode === 'random') {
      while (randomHistoryRef.current.length > 0) {
        const prevIdx = randomHistoryRef.current.pop()!;
        if (prevIdx >= 0 && prevIdx < playlist.length && prevIdx !== currentIndex) {
          setCurrentIndex(prevIdx);
          return;
        }
      }
      setCurrentIndex(pickRandomIndex(currentIndex, playlist.length));
    } else {
      setCurrentIndex((prev) => (prev - 1 + playlist.length) % playlist.length);
    }
  };

  // 🌟 6. 暴露直接播放指定歌曲的方法
  const playSong = (index: number) => {
    setCurrentIndex(index);
    if (!isPlaying) setIsPlaying(true); // 保证切歌后自动播放
  };

  const handleTimeUpdate = () => {
    if (audioRef.current) {
      const { currentTime, duration } = audioRef.current;
      setCurrentTime(currentTime);
      setDuration(duration || 0);
      setProgress((currentTime / (duration || 1)) * 100);

      if (lyrics.length > 0) {
        const activeLyric = lyrics.slice().reverse().find(l => currentTime >= l.time);
        if (activeLyric && activeLyric.text !== currentLyric) {
          setCurrentLyric(activeLyric.text);
        }
      }
    }
  };

  // 🌟 7. 处理歌曲结束
  const handleEnded = () => {
    if ((playMode === 'single' || playlist.length <= 1) && audioRef.current) {
      audioRef.current.currentTime = 0;
      audioRef.current.play().catch((err) => {
        if (err?.name !== 'AbortError') setIsPlaying(false);
      });
    } else {
      nextSong();
    }
  };

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const newProgress = Number(e.target.value);
    setProgress(newProgress);
    if (audioRef.current && audioRef.current.duration) {
      audioRef.current.currentTime = (newProgress / 100) * audioRef.current.duration;
    }
  };

  const setVolume = (val: number) => {
    setVolumeState(val);
    if (isMuted && val > 0) setIsMuted(false);
  };

  const toggleMute = () => setIsMuted(!isMuted);

  const togglePlayMode = () => {
    setPlayMode(prev => {
      const next: PlayMode = prev === 'loop' ? 'single' : prev === 'single' ? 'random' : 'loop';
      try { localStorage.setItem('blog-music-play-mode', next); } catch { /* ignore */ }
      return next;
    });
  };

  const currentSong = playlist[currentIndex];

  return (
    <MusicContext.Provider value={{
        playlist, currentIndex, currentSong, isPlaying, progress, currentTime, duration, currentLyric, isLoading,
        volume, isMuted, playMode, // 暴露新状态
        togglePlay, nextSong, prevSong, handleSeek,
        playSong, setVolume, toggleMute, togglePlayMode // 暴露新方法
    }}>
      {children}
      {currentSong && (
        <audio
          ref={audioRef}
          src={currentSong.src}
          onTimeUpdate={handleTimeUpdate}
          onEnded={handleEnded} // 使用我们重写的结束处理
          onLoadedMetadata={handleTimeUpdate}
        />
      )}
    </MusicContext.Provider>
  );
}

export const useMusic = () => {
  const context = useContext(MusicContext);
  if (!context) throw new Error("useMusic must be used within MusicProvider");
  return context;
};
